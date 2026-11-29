// ─────────────────────────────────────────────────────────────
// AdPilot — Sync Service
// Pipeline: Meta → Supabase raw → Metrics Engine → scores/signals/recommendations
// Idempotente. Concurrency lock. Rate limit. No bloquea UI.
//
// Multi-cuenta: cada sync corre sobre UNA cuenta publicitaria (userId + accountId).
//
// Quién llama:
//   - El usuario (POST /api/sync): cliente con su sesión; RLS ya acota a su
//     cuenta activa (migración 006).
//   - El cron (GET /api/cron/sync): cliente service-role, que SALTA RLS.
// Por eso TODAS las queries de este archivo filtran la cuenta de forma
// explícita (ad_account_id, o campaign_id IN campañas-de-la-cuenta). No
// depender de RLS aquí: con service-role un filtro faltante mezcla cuentas.
// ─────────────────────────────────────────────────────────────

import type { SupabaseClient } from '@supabase/supabase-js'
import { createClient } from '@/lib/db/supabase/server'
import {
  getAccountInfo,
  getCampaigns as fetchMetaCampaigns,
  getAccountInsightsDaily,
  type MetaCredentials,
} from '@/lib/meta/client'
import { MetaAuthError } from '@/lib/meta/errors'
import {
  conversionEvent,
  extractConversions,
  extractLandingPageViews,
  extractLinkClicks,
  extractRevenue,
  insightsCutoffDate,
} from '@/lib/meta/transform'
import { classifyCampaign, profitabilityUnknown } from '@/lib/scoring/classify'
import { campaignResult, objectiveKind } from '@/lib/scoring/objective'
import { metricsFromDailyRows, type DailyInsightRow } from '@/lib/scoring/metrics'
import { recommendationFromSignals } from '@/lib/scoring/recommendations'
import { calculateScore } from '@/lib/scoring/score'
import { detectSignals } from '@/lib/scoring/signals'
import { getUserScoringConfig } from '@/lib/scoring/user-config'
import { withCurrency } from '@/lib/scoring/config'
import { getAccountCurrency } from '@/lib/account-currency'
import { deliveryInfo, todayInTimezone } from '@/lib/scoring/delivery'

type Db = SupabaseClient

// ─── Concurrency Lock (por usuario + cuenta) ───
const activeSyncs = new Map<string, number>()
const LOCK_TTL = 3 * 60 * 1000 // 3 minutes

function acquireLock(key: string): boolean {
  const existing = activeSyncs.get(key)
  if (existing && Date.now() - existing < LOCK_TTL) return false
  activeSyncs.set(key, Date.now())
  return true
}

function releaseLock(key: string) {
  activeSyncs.delete(key)
}

// ─── Helpers ───

const IN_CHUNK = 100

function chunk<T>(items: T[], size: number): T[][] {
  const out: T[][] = []
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size))
  return out
}

// ─── Rate Limit ───
const RATE_LIMIT = 5 * 60 * 1000
export const STALE_AFTER = 15 * 60 * 1000

async function lastCompletedSync(db: Db, userId: string, accountId?: string): Promise<string | null> {
  let query = db
    .from('sync_log')
    .select('completed_at')
    .eq('user_id', userId)
    .eq('status', 'completed')
  if (accountId) query = query.eq('ad_account_id', accountId)

  const { data } = await query.order('completed_at', { ascending: false }).limit(1).maybeSingle()
  return (data?.completed_at as string | undefined) ?? null
}

async function hasActiveSync(db: Db, userId: string, accountId: string): Promise<boolean> {
  const { data } = await db
    .from('sync_log')
    .select('id, started_at')
    .eq('user_id', userId)
    .eq('ad_account_id', accountId)
    .eq('status', 'started')
    .order('started_at', { ascending: false })
    .limit(1)
    .maybeSingle()

  if (!data) return false
  const elapsed = Date.now() - new Date(data.started_at).getTime()
  if (elapsed > LOCK_TTL) {
    await db
      .from('sync_log')
      .update({ status: 'error', error_message: 'Timeout', completed_at: new Date().toISOString() })
      .eq('id', data.id)
    return false
  }
  return true
}

// ─── Step 1: Sync raw campaigns from Meta ───

async function syncCampaigns(db: Db, userId: string, creds: MetaCredentials): Promise<number> {
  const { accountId } = creds
  const [metaCampaigns, info] = await Promise.all([fetchMetaCampaigns(creds), getAccountInfo(creds)])

  const now = new Date().toISOString()
  let synced = 0

  // Moneda y zona horaria REALES de la cuenta (los defaults de la tabla son
  // USD / New_York). Si Meta no las devuelve, no se pisa lo que ya había.
  const account: Record<string, unknown> = { id: accountId, user_id: userId, updated_at: now }
  if (info.name) account.name = info.name
  if (info.currency) account.currency = info.currency
  if (info.timezone) account.timezone = info.timezone

  const { data: existingAccount } = await db.from('ad_accounts').select('id').eq('id', accountId).maybeSingle()
  if (existingAccount) {
    await db.from('ad_accounts').update(account).eq('id', accountId)
  } else {
    await db.from('ad_accounts').insert({ name: accountId, created_at: now, ...account })
  }

  const metaIds = new Set<string>()
  for (const c of metaCampaigns) {
    metaIds.add(c.id)
    await db.from('campaigns').upsert(
      {
        id: c.id,
        ad_account_id: accountId,
        user_id: userId,
        name: c.name,
        status: c.status,
        objective: c.objective || 'OUTCOME_SALES',
        daily_budget: c.daily_budget ? parseFloat(c.daily_budget) / 100 : 0,
        lifetime_budget: c.lifetime_budget ? parseFloat(c.lifetime_budget) / 100 : null,
        delivery_status: c.effective_status || 'ACTIVE',
        sync_status: 'synced',
        last_synced_at: now,
        meta_created_at: c.created_time,
        meta_updated_at: c.updated_time,
        is_active: c.status === 'ACTIVE',
      },
      { onConflict: 'id' }
    )
    synced++
  }

  // Soft-delete: campañas de ESTA cuenta que ya no están en Meta.
  const { data: dbCampaigns } = await db
    .from('campaigns')
    .select('id')
    .eq('user_id', userId)
    .eq('ad_account_id', accountId)
    .eq('is_active', true)

  for (const dc of dbCampaigns ?? []) {
    if (!metaIds.has(dc.id)) {
      await db.from('campaigns').update({ is_active: false, last_synced_at: now }).eq('id', dc.id)
    }
  }

  return synced
}

// ─── Step 2: Sync daily insights from Meta ───
// Una fila REAL por campaña y por día (time_increment=1), últimos 14 días + hoy.
// Upsert por (campaign_id, date): re-sincronizar corrige el mismo día, no lo duplica.

const UPSERT_CHUNK = 500

async function syncInsights(db: Db, userId: string, creds: MetaCredentials): Promise<number> {
  // Los presets last_Nd de Meta NO incluyen el día en curso. Sin pedir 'today'
  // aparte, una campaña lanzada hoy se sincroniza sin ninguna métrica.
  const [past, today] = await Promise.all([
    getAccountInsightsDaily(creds, 'last_14d'),
    getAccountInsightsDaily(creds, 'today'),
  ])
  const insights = [...past, ...today]
  if (insights.length === 0) return 0

  // Solo campañas de esta cuenta que existen en BD (evita fallar por FK con
  // campañas archivadas/eliminadas que Meta aún reporta en insights).
  const { data: known } = await db
    .from('campaigns')
    .select('id')
    .eq('user_id', userId)
    .eq('ad_account_id', creds.accountId)
  const knownIds = new Set((known ?? []).map(c => c.id as string))

  const rows = []
  for (const i of insights) {
    if (!i.date_start || !knownIds.has(i.campaign_id)) continue

    const spend = parseFloat(i.spend || '0') || 0
    const conversions = Math.round(extractConversions(i.actions))
    const conversionValue = extractRevenue(i.action_values)

    rows.push({
      campaign_id: i.campaign_id,
      date: i.date_start,
      impressions: parseInt(i.impressions || '0') || 0,
      clicks: parseInt(i.clicks || '0') || 0,
      spend: Math.round(spend * 100) / 100,
      reach: parseInt(i.reach || '0') || 0,
      frequency: Math.round((parseFloat(i.frequency || '0') || 0) * 100) / 100,
      cpc: Math.round((parseFloat(i.cpc || '0') || 0) * 10000) / 10000,
      cpm: Math.round((parseFloat(i.cpm || '0') || 0) * 10000) / 10000,
      ctr: Math.round((parseFloat(i.ctr || '0') || 0) * 10000) / 10000,
      conversions,
      conversion_value: Math.round(conversionValue * 100) / 100,
      cost_per_conversion: conversions > 0 ? Math.round((spend / conversions) * 100) / 100 : 0,
      // Resultado de campañas de Tráfico + qué evento se contó como conversión
      landing_page_views: Math.round(extractLandingPageViews(i.actions)),
      link_clicks: Math.round(extractLinkClicks(i.actions)),
      conversion_event: conversionEvent(i.actions),
    })
  }

  let synced = 0
  for (const part of chunk(rows, UPSERT_CHUNK)) {
    const { error } = await db.from('ad_insights_daily').upsert(part, { onConflict: 'campaign_id,date' })
    if (error) throw new Error(`No se pudieron guardar los insights: ${error.message}`)
    synced += part.length
  }

  return synced
}

// ─── Step 3: Run Metrics Engine over persisted insights ───
// Reads ad_insights_daily, runs the pipeline, persists:
//   campaign_scores, campaign_signals, recommendations
// Versioned by snapshot_date + is_current flag.

async function runMetricsEngine(
  db: Db,
  userId: string,
  accountId: string
): Promise<{ scores: number; signals: number; recs: number }> {
  const today = new Date().toISOString().split('T')[0]
  const timeWindow = 'last_7d'
  // Solo días reales recientes: una campaña pausada hace meses no debe
  // analizarse con datos viejos como si fueran "los últimos 7 días".
  const cutoff = insightsCutoffDate(7)

  // Metas de ESTA cuenta (costo máximo por conversión / ROAS). Si no hay, el
  // motor lo sabe (hasUserTargetCPA = false) y no afirma rentabilidad.
  // ...y en la moneda de la cuenta: los umbrales de dinero del motor están en
  // dólares y se escalan (una cuenta en quetzales no se juzga con vara de USD).
  const currency = await getAccountCurrency(db, accountId)
  const config = withCurrency(await getUserScoringConfig(db, userId, accountId), currency)

  // Campañas de esta cuenta (todas: para invalidar; activas: para puntuar).
  const { data: accountCampaigns } = await db
    .from('campaigns')
    .select('id, name, status, objective, daily_budget, is_active, delivery_status')
    .eq('user_id', userId)
    .eq('ad_account_id', accountId)

  // "Hoy" según la zona horaria de la cuenta: los días de Meta se cortan ahí.
  const { data: accountRow } = await db.from('ad_accounts').select('timezone').eq('id', accountId).maybeSingle()
  const accountToday = todayInTimezone(accountRow?.timezone as string | null | undefined)

  const allIds = (accountCampaigns ?? []).map(c => c.id as string)

  // Mark previous outputs of THIS account as not current
  for (const ids of chunk(allIds, IN_CHUNK)) {
    await db.from('campaign_scores').update({ is_current: false }).eq('user_id', userId).eq('is_current', true).in('campaign_id', ids)
    await db.from('campaign_signals').update({ is_current: false }).eq('user_id', userId).eq('is_current', true).in('campaign_id', ids)
    await db.from('recommendations').update({ is_current: false }).eq('user_id', userId).eq('is_current', true).in('campaign_id', ids)
  }

  const campaigns = (accountCampaigns ?? []).filter(c => c.is_active)
  if (campaigns.length === 0) return { scores: 0, signals: 0, recs: 0 }

  let scoresWritten = 0
  let signalsWritten = 0
  let recsWritten = 0

  for (const c of campaigns) {
    const { data: rows } = await db
      .from('ad_insights_daily')
      .select('date, spend, impressions, clicks, ctr, cpc, cpm, conversions, conversion_value, frequency, reach, landing_page_views, link_clicks, conversion_event')
      .eq('campaign_id', c.id)
      .gte('date', cutoff)
      .order('date', { ascending: false })
      .limit(7)

    if (!rows || rows.length === 0) continue

    // Pipeline — cada campaña se evalúa contra su objetivo.
    const objective = objectiveKind(c.objective)
    const event = dominantConversionEvent(rows)
    const metrics = metricsFromDailyRows(rows as DailyInsightRow[])
    const classification = classifyCampaign(metrics, config, objective)
    const unknownProfit = profitabilityUnknown(metrics, config, objective)
    const score = calculateScore(metrics, classification, {
      profitabilityUnknown: unknownProfit,
      moneyScale: config.moneyScale,
    })
    // ¿Sigue entregando? Meta no manda fila de un día sin impresiones, así que
    // se mide el hueco entre el último día con entrega y hoy.
    const delivery = deliveryInfo(
      rows as { date: string; impressions: number; spend: number }[],
      accountToday,
      c.delivery_status as string | null
    )
    const signals = detectSignals({ metrics, classification, score, config, objective, delivery })
    const rec = recommendationFromSignals(signals, classification, metrics, score, {
      objective,
      config,
      conversionEvent: event,
    })
    const result = campaignResult(objective, metrics, event)

    // Persist score snapshot
    const { error: scoreErr } = await db.from('campaign_scores').upsert(
      {
        user_id: userId,
        campaign_id: c.id,
        snapshot_date: today,
        time_window: timeWindow,
        score: score.score,
        confidence: score.confidence,
        classification,
        metrics_snapshot: {
          ...metrics,
          currency: config.currency,
          objectiveKind: objective,
          conversionEvent: event,
          result,
          profitabilityUnknown: unknownProfit,
          lastDeliveryDate: delivery.lastDeliveryDate,
          idleDays: delivery.idleDays,
        } as unknown as Record<string, unknown>,
        is_current: true,
      },
      { onConflict: 'user_id,campaign_id,snapshot_date,time_window' }
    )
    if (!scoreErr) scoresWritten++

    // Persist signals (one row per signal type detected)
    for (const s of signals) {
      const { error: sigErr } = await db.from('campaign_signals').upsert(
        {
          user_id: userId,
          campaign_id: c.id,
          snapshot_date: today,
          time_window: timeWindow,
          signal_type: s.type,
          severity: s.severity,
          confidence: s.confidence,
          explanation: s.explanation,
          impact_value: s.impact_value,
          impact_type: s.impact_type,
          triggered_metrics: s.triggered_metrics as unknown as Record<string, unknown>,
          is_current: true,
        },
        { onConflict: 'user_id,campaign_id,snapshot_date,signal_type,time_window' }
      )
      if (!sigErr) signalsWritten++
    }

    // Persist recommendation
    const { error: recErr } = await db.from('recommendations').insert({
      user_id: userId,
      campaign_id: c.id,
      action: rec.action,
      label: actionLabel(rec.action),
      score: score.score,
      confidence: rec.confidence,
      impact_value: rec.expectedImpact.value,
      impact_type: rec.expectedImpact.type,
      reason: rec.reason,
      snapshot_date: today,
      is_current: true,
    })
    if (!recErr) recsWritten++
  }

  return { scores: scoresWritten, signals: signalsWritten, recs: recsWritten }
}

// Evento de conversión de la ventana: el único presente, o 'mixed' si hay varios.
function dominantConversionEvent(rows: { conversion_event?: string | null }[]): string | null {
  const events = new Set(rows.map(r => r.conversion_event).filter((e): e is string => Boolean(e)))
  if (events.size === 0) return null
  return events.size === 1 ? [...events][0] : 'mixed'
}

const actionLabels: Record<string, string> = {
  PAUSE: 'Pausar',
  SCALE: 'Escalar',
  REVIEW_CREATIVE: 'Revisar creativo',
  REVIEW_TARGETING: 'Revisar segmentación',
  FIX_LANDING: 'Revisar landing',
  REDUCE_BUDGET: 'Reducir presupuesto',
  MONITOR: 'Vigilar',
  WAIT: 'Esperar',
  CHECK_DELIVERY: 'Revisar entrega',
}
const actionLabel = (a: string) => actionLabels[a] ?? a

// ─── Public: Full Sync ───

export interface SyncResult {
  ok: boolean
  sync_id?: string
  campaigns_synced: number
  insights_synced: number
  scores_written?: number
  signals_written?: number
  recommendations_written?: number
  error?: string
  /** El token dejó de servir: la conexión quedó marcada y hay que pegar uno nuevo. */
  token_problem?: boolean
}

export interface SyncOptions {
  /** Cliente a usar. Por defecto, el de la sesión del usuario. El cron pasa uno service-role. */
  db?: Db
}

export async function fullSync(
  userId: string,
  token: string,
  accountId: string,
  options: SyncOptions = {}
): Promise<SyncResult> {
  const db = options.db ?? (await createClient())
  const busy = 'Ya hay una sincronización en curso para esta cuenta'

  const isRunning = await hasActiveSync(db, userId, accountId)
  if (isRunning) return { ok: false, campaigns_synced: 0, insights_synced: 0, error: busy }
  // Lock por usuario + cuenta: sincronizar una cuenta no bloquea a las otras.
  const lockKey = `${userId}:${accountId}`
  if (!acquireLock(lockKey)) return { ok: false, campaigns_synced: 0, insights_synced: 0, error: busy }

  const { data: logEntry } = await db
    .from('sync_log')
    .insert({ user_id: userId, ad_account_id: accountId, sync_type: 'full', status: 'started' })
    .select('id')
    .single()
  const syncId = logEntry?.id as string | undefined

  try {
    const creds: MetaCredentials = { token, accountId }
    const campaignsSynced = await syncCampaigns(db, userId, creds)
    const insightsSynced = await syncInsights(db, userId, creds)
    const engine = await runMetricsEngine(db, userId, accountId)

    if (syncId) {
      await db
        .from('sync_log')
        .update({
          status: 'completed',
          campaigns_synced: campaignsSynced,
          insights_synced: insightsSynced,
          completed_at: new Date().toISOString(),
        })
        .eq('id', syncId)
    }

    releaseLock(lockKey)
    return {
      ok: true,
      sync_id: syncId,
      campaigns_synced: campaignsSynced,
      insights_synced: insightsSynced,
      scores_written: engine.scores,
      signals_written: engine.signals,
      recommendations_written: engine.recs,
    }
  } catch (err) {
    const message = err instanceof Error ? err.message : 'No se pudo sincronizar'
    const tokenProblem = err instanceof MetaAuthError

    // Token muerto: se marca la conexión para que la app lo diga en vez de
    // seguir intentando con un token que ya no sirve.
    if (tokenProblem) {
      await db
        .from('meta_connections')
        .update({ token_status: (err as MetaAuthError).status })
        .eq('user_id', userId)
        .eq('ad_account_id', accountId)
    }

    if (syncId) {
      await db
        .from('sync_log')
        .update({ status: 'error', error_message: message, completed_at: new Date().toISOString() })
        .eq('id', syncId)
    }
    releaseLock(lockKey)
    return {
      ok: false,
      sync_id: syncId,
      campaigns_synced: 0,
      insights_synced: 0,
      error: message,
      token_problem: tokenProblem,
    }
  }
}

// ─── Public: estado y rate limit (rutas del usuario; RLS acota a la cuenta activa) ───

export async function getSyncStatus(
  userId: string
): Promise<{ last_sync: string | null; stale: boolean; syncing: boolean; last_error: string | null }> {
  const db = await createClient()

  const { data: recent } = await db
    .from('sync_log')
    .select('status, error_message, started_at')
    .eq('user_id', userId)
    .order('started_at', { ascending: false })
    .limit(1)
    .maybeSingle()

  const lastSync = await lastCompletedSync(db, userId)
  const syncing =
    recent?.status === 'started' && Date.now() - new Date(recent.started_at as string).getTime() < LOCK_TTL
  const stale = !lastSync || Date.now() - new Date(lastSync).getTime() > STALE_AFTER

  return {
    last_sync: lastSync,
    stale,
    syncing,
    // Solo si el intento MÁS RECIENTE falló (un sync posterior exitoso lo borra).
    last_error: recent?.status === 'error' ? ((recent.error_message as string | null) ?? 'Error al sincronizar') : null,
  }
}

export async function checkSyncRateLimit(userId: string): Promise<{ allowed: boolean; waitSeconds?: number }> {
  const db = await createClient()
  const last = await lastCompletedSync(db, userId)
  if (last) {
    const elapsed = Date.now() - new Date(last).getTime()
    if (elapsed < RATE_LIMIT) {
      return { allowed: false, waitSeconds: Math.ceil((RATE_LIMIT - elapsed) / 1000) }
    }
  }
  return { allowed: true }
}

/** Para el cron: última sincronización completada de una cuenta concreta. */
export async function lastSyncOfAccount(db: Db, userId: string, accountId: string): Promise<string | null> {
  return lastCompletedSync(db, userId, accountId)
}
