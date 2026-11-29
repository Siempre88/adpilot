// AdPilot — Scoring: lectura DB-first.
// Lee de Supabase (campaigns + insights + scores + signals + recommendations).
// NO recalcula nada: el sync ya corrió el pipeline. Single source of truth para
// consumidores que necesitan CampaignWithMetrics sin pegarle a Meta.

import { createClient } from '@/lib/db/supabase/server'
import type {
  CampaignClassification,
  CampaignRecommendation,
  CampaignStatus,
  CampaignWithMetrics,
  DeliveryStatus,
  ImpactAnalysis,
  ImpactType,
  RecommendationAction,
  RecommendationConfidence,
} from '@/shared/types/database'
import { type DailyInsightRow, metricsFromDailyRows } from './metrics'
import { campaignResult, measuresConversions, objectiveKind, objectiveLabel } from './objective'
import { insightsCutoffDate } from '@/lib/meta/transform'
import { formatAmount } from '@/lib/currency'

const ACTION_LABELS: Record<RecommendationAction, string> = {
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

const r2 = (n: number) => Math.round(n * 100) / 100

// Ventanas que la app puede mostrar. El sync guarda 14 días + hoy.
export const CAMPAIGN_WINDOWS = [1, 3, 7, 14] as const
export const DEFAULT_CAMPAIGN_WINDOW = 7

export function normalizeWindow(days: unknown): number {
  const n = Number(days)
  return (CAMPAIGN_WINDOWS as readonly number[]).includes(n) ? n : DEFAULT_CAMPAIGN_WINDOW
}

export async function getCampaignsFromDB(
  userId: string,
  windowDays: number = DEFAULT_CAMPAIGN_WINDOW
): Promise<CampaignWithMetrics[]> {
  const supabase = await createClient()

  const [campsRes, scoresRes, recsRes] = await Promise.all([
    supabase.from('campaigns').select('*').eq('user_id', userId).eq('is_active', true).order('name'),
    supabase.from('campaign_scores').select('campaign_id, score, confidence, classification, metrics_snapshot').eq('user_id', userId).eq('is_current', true),
    supabase
      .from('recommendations')
      .select('campaign_id, action, label, confidence, impact_value, impact_type, reason')
      .eq('user_id', userId)
      .eq('is_current', true),
  ])

  const campaigns = campsRes.data ?? []
  if (campaigns.length === 0) return []

  const scoreById = new Map((scoresRes.data ?? []).map(s => [s.campaign_id, s]))
  const recById = new Map((recsRes.data ?? []).map(r => [r.campaign_id, r]))

  // Load insight totals for the requested window
  const ids = campaigns.map(c => c.id)
  const totalsById = await loadTotals(supabase, ids, windowDays)

  // Moneda de cada cuenta: todos los montos de Meta vienen en ella.
  const accountIds = [...new Set(campaigns.map(c => c.ad_account_id as string))]
  const { data: accountRows } = await supabase.from('ad_accounts').select('id, currency').in('id', accountIds)
  const currencyByAccount = new Map((accountRows ?? []).map(a => [a.id as string, (a.currency as string) || 'USD']))

  const out: CampaignWithMetrics[] = campaigns.map(c => {
    const totals = totalsById.get(c.id) ?? emptyTotals()
    // La nota y la decisión las calcula el sync sobre los últimos 7 días, y solo
    // para campañas con entrega reciente. Sin nota = sin datos: no es un 0 ni
    // una orden de "vigilar".
    const score = scoreById.get(c.id)
    const rec = recById.get(c.id)
    const hasData = totalsById.has(c.id) || Boolean(score)

    const cur = currencyByAccount.get(c.ad_account_id as string) ?? 'USD'
    const kind = objectiveKind(c.objective)
    const result = campaignResult(kind, totals, totals.conversionEvent)
    const tracksConversions = measuresConversions(kind, totals)

    const classification: CampaignClassification = (score?.classification as CampaignClassification) ?? 'no_data'
    const action: RecommendationAction = (rec?.action as RecommendationAction) ?? (hasData ? 'MONITOR' : 'WAIT')
    const confidence: RecommendationConfidence = (rec?.confidence as RecommendationConfidence) ?? (score?.confidence as RecommendationConfidence) ?? 'low'
    const impactValue = Number(rec?.impact_value ?? 0)
    const impactType: ImpactType = (rec?.impact_type as ImpactType) ?? 'opportunity'

    const recommendation: CampaignRecommendation = {
      action,
      label: rec?.label ?? ACTION_LABELS[action] ?? action,
      reason: rec?.reason ?? '',
      priority: priorityFromAction(action, impactType),
      confidence,
      explanation: { headline: ACTION_LABELS[action] ?? action, reason: rec?.reason ?? '', trigger_metrics: [] },
    }

    const impact: ImpactAnalysis = {
      type: impactType,
      value: impactValue,
      confidence,
      description: impactValue > 0
        ? (impactType === 'loss_prevention'
            ? `Ahorras ${formatAmount(impactValue, cur)}/día`
            : `+${formatAmount(impactValue, cur)}/día`)
        : 'Sin impacto estimable',
    }

    return {
      id: c.id,
      ad_account_id: c.ad_account_id,
      name: c.name,
      status: c.status as CampaignStatus,
      objective: c.objective,
      daily_budget: Number(c.daily_budget) || 0,
      lifetime_budget: c.lifetime_budget != null ? Number(c.lifetime_budget) : null,
      delivery_status: c.delivery_status as DeliveryStatus,
      created_at: c.created_at,
      updated_at: c.updated_at,
      total_spend: totals.spend,
      total_impressions: totals.impressions,
      total_clicks: totals.clicks,
      total_conversions: totals.conversions,
      total_conversion_value: totals.revenue,
      avg_ctr: totals.ctr,
      avg_cpc: totals.cpc,
      avg_cpm: totals.cpm,
      roas: totals.roas,
      cpa: totals.cpa,
      avg_frequency: totals.frequency,
      classification,
      ctr_trend: 0,
      cpa_trend: 0,
      roas_trend: 0,
      score: Number(score?.score ?? 0),
      recommendation,
      impact,
      has_data: hasData,
      currency: cur,
      has_revenue: totals.hasRevenue,
      avg_conversion_value: totals.hasRevenue && totals.conversions > 0 ? r2(totals.revenue / totals.conversions) : null,
      objective_label: objectiveLabel(kind),
      measures_conversions: tracksConversions,
      result_label: result.label,
      result_count: result.count,
      cost_per_result: result.cost,
      result_unit: result.unit,
      profitability_unknown: Boolean(
        (score?.metrics_snapshot as { profitabilityUnknown?: boolean } | null | undefined)?.profitabilityUnknown
      ),
    }
  })

  // Orden por defecto: score, luego gasto, luego la más reciente en Meta.
  // Sin los desempates, las campañas sin datos quedaban en orden alfabético
  // y una campaña recién lanzada se perdía al fondo de la lista.
  const metaCreatedById = new Map(
    campaigns.map(c => [c.id as string, c.meta_created_at ? new Date(c.meta_created_at).getTime() : 0])
  )
  out.sort(
    (a, b) =>
      b.score - a.score ||
      b.total_spend - a.total_spend ||
      (metaCreatedById.get(b.id) ?? 0) - (metaCreatedById.get(a.id) ?? 0)
  )
  return out
}

// ─── Helpers ───

function priorityFromAction(action: RecommendationAction, impactType: ImpactType): CampaignRecommendation['priority'] {
  if (action === 'PAUSE' || action === 'FIX_LANDING') return 'urgent'
  if (action === 'CHECK_DELIVERY') return 'risk'
  if (action === 'SCALE') return 'opportunity'
  if (action === 'REVIEW_CREATIVE' || action === 'REVIEW_TARGETING' || action === 'REDUCE_BUDGET') {
    return impactType === 'loss_prevention' ? 'risk' : 'opportunity'
  }
  return 'info'
}

interface InsightTotals {
  spend: number
  revenue: number
  conversions: number
  clicks: number
  impressions: number
  ctr: number
  cpc: number
  cpm: number
  frequency: number
  roas: number
  cpa: number
  landingPageViews: number
  linkClicks: number
  hasRevenue: boolean
  conversionEvent: string | null
}

function emptyTotals(): InsightTotals {
  return {
    spend: 0, revenue: 0, conversions: 0, clicks: 0, impressions: 0,
    ctr: 0, cpc: 0, cpm: 0, frequency: 0, roas: 0, cpa: 0,
    landingPageViews: 0, linkClicks: 0, hasRevenue: false, conversionEvent: null,
  }
}

async function loadTotals(
  supabase: Awaited<ReturnType<typeof createClient>>,
  campaignIds: string[],
  windowDays: number
): Promise<Map<string, InsightTotals>> {
  const map = new Map<string, InsightTotals>()
  if (campaignIds.length === 0) return map

  const { data } = await supabase
    .from('ad_insights_daily')
    .select('campaign_id, spend, conversion_value, conversions, clicks, impressions, frequency, reach, ctr, cpc, cpm, landing_page_views, link_clicks, conversion_event')
    .in('campaign_id', campaignIds)
    .gte('date', insightsCutoffDate(windowDays))
    .order('date', { ascending: false })

  if (!data) return map

  // Group rows per campaign, keep the last `windowDays` dates each
  const rowsByCampaign = new Map<string, DailyInsightRow[]>()
  const eventsByCampaign = new Map<string, Set<string>>()
  const counters = new Map<string, number>()
  for (const row of data) {
    const cid = row.campaign_id as string
    const seen = counters.get(cid) ?? 0
    if (seen >= windowDays) continue
    counters.set(cid, seen + 1)
    const list = rowsByCampaign.get(cid) ?? []
    list.push(row as DailyInsightRow)
    rowsByCampaign.set(cid, list)
    if (row.conversion_event) {
      const events = eventsByCampaign.get(cid) ?? new Set<string>()
      events.add(row.conversion_event as string)
      eventsByCampaign.set(cid, events)
    }
  }

  for (const [cid, rows] of rowsByCampaign) {
    const m = metricsFromDailyRows(rows)
    const events = eventsByCampaign.get(cid)
    map.set(cid, {
      landingPageViews: m.landingPageViews,
      linkClicks: m.linkClicks,
      hasRevenue: m.hasRevenue,
      conversionEvent: !events || events.size === 0 ? null : events.size === 1 ? [...events][0] : 'mixed',
      spend: m.spend,
      revenue: m.revenue,
      conversions: m.conversions,
      clicks: m.clicks,
      impressions: m.impressions,
      ctr: m.ctr,
      cpc: m.cpc,
      cpm: m.cpm,
      frequency: m.frequency,
      roas: m.roas,
      cpa: m.cpa,
    })
  }
  return map
}
