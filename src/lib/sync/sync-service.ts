// ─────────────────────────────────────────────────────────────
// AdPilot — Sync Service
// Pipeline: Meta → Supabase raw → Metrics Engine → scores/signals/recommendations
// Idempotente. Concurrency lock. Rate limit. No bloquea UI.
//
// Multi-cuenta: todo corre sobre la cuenta ACTIVA del usuario. Las queries
// filtran por user_id y RLS (migración 006) las acota a esa cuenta, así que el
// soft-delete, el rate limit y el "último sync" son por cuenta sin filtrar aquí.
// ─────────────────────────────────────────────────────────────

import { createClient } from '@/lib/db/supabase/server'
import {
  getCampaigns as fetchMetaCampaigns,
  getAccountInsightsDaily,
  type MetaCredentials,
} from '@/lib/meta/client'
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

// ─── Concurrency Lock ───
const activeSyncs = new Map<string, number>()
const LOCK_TTL = 3 * 60 * 1000 // 3 minutes

function acquireLock(userId: string): boolean {
  const existing = activeSyncs.get(userId)
  if (existing && Date.now() - existing < LOCK_TTL) return false
  activeSyncs.set(userId, Date.now())
  return true
}

function releaseLock(userId: string) {
  activeSyncs.delete(userId)
}

// ─── Rate Limit ───
const RATE_LIMIT = 5 * 60 * 1000

async function checkRateLimit(userId: string): Promise<{ allowed: boolean; waitSeconds?: number }> {
  const supabase = await createClient()
  const { data } = await supabase
    .from('sync_log')
    .select('completed_at')
    .eq('user_id', userId)
    .eq('status', 'completed')
    .order('completed_at', { ascending: false })
    .limit(1)
    .single()

  if (data?.completed_at) {
    const elapsed = Date.now() - new Date(data.completed_at).getTime()
    if (elapsed < RATE_LIMIT) {
      return { allowed: false, waitSeconds: Math.ceil((RATE_LIMIT - elapsed) / 1000) }
    }
  }
  return { allowed: true }
}

async function hasActiveSync(userId: string): Promise<boolean> {
  const supabase = await createClient()
  const { data } = await supabase
    .from('sync_log')
    .select('id, started_at')
    .eq('user_id', userId)
    .eq('status', 'started')
    .order('started_at', { ascending: false })
    .limit(1)
    .single()

  if (!data) return false
  const elapsed = Date.now() - new Date(data.started_at).getTime()
  if (elapsed > LOCK_TTL) {
    await supabase
      .from('sync_log')
      .update({ status: 'error', error_message: 'Timeout', completed_at: new Date().toISOString() })
      .eq('id', data.id)
    return false
  }
  return true
}

// ─── Step 1: Sync raw campaigns from Meta ───

async function syncCampaigns(userId: string, creds: MetaCredentials): Promise<number> {
  const { accountId } = creds
  const metaCampaigns = await fetchMetaCampaigns(creds)

  const supabase = await createClient()
  const now = new Date().toISOString()
  let synced = 0

  await supabase
    .from('ad_accounts')
    .upsert({ id: accountId, user_id: userId, name: accountId, created_at: now }, { onConflict: 'id' })

  const metaIds = new Set<string>()
  for (const c of metaCampaigns) {
    metaIds.add(c.id)
    await supabase.from('campaigns').upsert(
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

  // Soft-delete campaigns no longer in Meta
  const { data: dbCampaigns } = await supabase
    .from('campaigns')
    .select('id')
    .eq('user_id', userId)
    .eq('is_active', true)

  if (dbCampaigns) {
    for (const dc of dbCampaigns) {
      if (!metaIds.has(dc.id)) {
        await supabase.from('campaigns').update({ is_active: false, last_synced_at: now }).eq('id', dc.id)
      }
    }
  }

  return synced
}

// ─── Step 2: Sync daily insights from Meta ───
// Una fila REAL por campaña y por día (time_increment=1), últimos 14 días.
// Upsert por (campaign_id, date): re-sincronizar corrige el mismo día, no lo duplica.

const UPSERT_CHUNK = 500

async function syncInsights(userId: string, creds: MetaCredentials): Promise<number> {
  // Los presets last_Nd de Meta NO incluyen el día en curso. Sin pedir 'today'
  // aparte, una campaña lanzada hoy se sincroniza sin ninguna métrica.
  const [past, today] = await Promise.all([
    getAccountInsightsDaily(creds, 'last_14d'),
    getAccountInsightsDaily(creds, 'today'),
  ])
  const insights = [...past, ...today]
  if (insights.length === 0) return 0

  const supabase = await createClient()

  // Solo campañas que existen en BD para este usuario (evita fallar por FK
  // con campañas archivadas/eliminadas que Meta aún reporta en insights).
  const { data: known } = await supabase.from('campaigns').select('id').eq('user_id', userId)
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
  for (let start = 0; start < rows.length; start += UPSERT_CHUNK) {
    const chunk = rows.slice(start, start + UPSERT_CHUNK)
    const { error } = await supabase.from('ad_insights_daily').upsert(chunk, { onConflict: 'campaign_id,date' })
    if (error) throw new Error(`No se pudieron guardar los insights: ${error.message}`)
    synced += chunk.length
  }

  return synced
}

// ─── Step 3: Run Metrics Engine over persisted insights ───
// Reads ad_insights_daily, runs the pipeline, persists:
//   campaign_scores, campaign_signals, recommendations
// Versioned by snapshot_date + is_current flag.

async function runMetricsEngine(
  userId: string,
  accountId: string
): Promise<{ scores: number; signals: number; recs: number }> {
  const supabase = await createClient()
  const today = new Date().toISOString().split('T')[0]
  const timeWindow = 'last_7d'
  // Solo días reales recientes: una campaña pausada hace meses no debe
  // analizarse con datos viejos como si fueran "los últimos 7 días".
  const cutoff = insightsCutoffDate(7)

  // Metas de ESTA cuenta (costo máximo por conversión / ROAS). Si no hay, el
  // motor lo sabe (hasUserTargetCPA = false) y no afirma rentabilidad.
  const config = await getUserScoringConfig(supabase, userId, accountId)

  // Mark previous outputs as not current
  await supabase.from('campaign_scores').update({ is_current: false }).eq('user_id', userId).eq('is_current', true)
  await supabase.from('campaign_signals').update({ is_current: false }).eq('user_id', userId).eq('is_current', true)
  await supabase.from('recommendations').update({ is_current: false }).eq('user_id', userId).eq('is_current', true)

  const { data: campaigns } = await supabase
    .from('campaigns')
    .select('id, name, status, objective, daily_budget')
    .eq('user_id', userId)
    .eq('is_active', true)

  if (!campaigns || campaigns.length === 0) return { scores: 0, signals: 0, recs: 0 }

  let scoresWritten = 0
  let signalsWritten = 0
  let recsWritten = 0

  for (const c of campaigns) {
    const { data: rows } = await supabase
      .from('ad_insights_daily')
      .select('spend, impressions, clicks, ctr, cpc, cpm, conversions, conversion_value, frequency, reach, landing_page_views, link_clicks, conversion_event')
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
    const score = calculateScore(metrics, classification, { profitabilityUnknown: unknownProfit })
    const signals = detectSignals({ metrics, classification, score, config, objective })
    const rec = recommendationFromSignals(signals, classification, metrics, score, {
      objective,
      config,
      conversionEvent: event,
    })
    const result = campaignResult(objective, metrics, event)

    // Persist score snapshot
    const { error: scoreErr } = await supabase.from('campaign_scores').upsert(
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
          objectiveKind: objective,
          conversionEvent: event,
          result,
          profitabilityUnknown: unknownProfit,
        } as unknown as Record<string, unknown>,
        is_current: true,
      },
      { onConflict: 'user_id,campaign_id,snapshot_date,time_window' }
    )
    if (!scoreErr) scoresWritten++

    // Persist signals (one row per signal type detected)
    for (const s of signals) {
      const { error: sigErr } = await supabase.from('campaign_signals').upsert(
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
    const { error: recErr } = await supabase.from('recommendations').insert({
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
}

export async function fullSync(userId: string, token: string, accountId: string): Promise<SyncResult> {
  const isRunning = await hasActiveSync(userId)
  if (isRunning) return { ok: false, campaigns_synced: 0, insights_synced: 0, error: 'Sync ya en progreso' }
  // Lock por usuario + cuenta: sincronizar una cuenta no bloquea a las otras.
  const lockKey = `${userId}:${accountId}`
  if (!acquireLock(lockKey)) return { ok: false, campaigns_synced: 0, insights_synced: 0, error: 'Sync bloqueada' }

  const supabase = await createClient()
  const { data: logEntry } = await supabase
    .from('sync_log')
    .insert({ user_id: userId, ad_account_id: accountId, sync_type: 'full', status: 'started' })
    .select('id')
    .single()
  const syncId = logEntry?.id

  try {
    const creds: MetaCredentials = { token, accountId }
    const campaignsSynced = await syncCampaigns(userId, creds)
    const insightsSynced = await syncInsights(userId, creds)
    const engine = await runMetricsEngine(userId, accountId)

    if (syncId) {
      await supabase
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
    if (syncId) {
      await supabase
        .from('sync_log')
        .update({
          status: 'error',
          error_message: err instanceof Error ? err.message : 'Unknown error',
          completed_at: new Date().toISOString(),
        })
        .eq('id', syncId)
    }
    releaseLock(lockKey)
    return {
      ok: false,
      sync_id: syncId,
      campaigns_synced: 0,
      insights_synced: 0,
      error: err instanceof Error ? err.message : 'Sync failed',
    }
  }
}

export async function getSyncStatus(userId: string): Promise<{ last_sync: string | null; stale: boolean; syncing: boolean }> {
  const supabase = await createClient()

  const { data: running } = await supabase
    .from('sync_log')
    .select('id')
    .eq('user_id', userId)
    .eq('status', 'started')
    .limit(1)

  const { data: last } = await supabase
    .from('sync_log')
    .select('completed_at')
    .eq('user_id', userId)
    .eq('status', 'completed')
    .order('completed_at', { ascending: false })
    .limit(1)
    .single()

  const lastSync = last?.completed_at || null
  const stale = !lastSync || Date.now() - new Date(lastSync).getTime() > 15 * 60 * 1000
  return { last_sync: lastSync, stale, syncing: (running?.length || 0) > 0 }
}

export async function checkSyncRateLimit(userId: string): Promise<{ allowed: boolean; waitSeconds?: number }> {
  return checkRateLimit(userId)
}
