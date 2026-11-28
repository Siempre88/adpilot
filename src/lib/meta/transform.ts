// AdPilot — Meta layer: normalización y mapeo de payloads crudos.
// Sin acceso a red, sin lógica de scoring. Solo conversiones puras.

import type { DatePreset, MetaInsightAction } from './types'

export function parseNum(val: string | undefined, fallback = 0): number {
  if (!val) return fallback
  const n = parseFloat(val)
  return isNaN(n) ? fallback : Math.round(n * 100) / 100
}

export function daysFromPreset(preset: DatePreset): number {
  const map: Record<DatePreset, number> = {
    today: 1,
    yesterday: 1,
    last_3d: 3,
    last_7d: 7,
    last_14d: 14,
    last_30d: 30,
    last_90d: 90,
    maximum: 365,
  }
  return map[preset] ?? 7
}

export function extractAction(actions: MetaInsightAction[] | undefined, type: string): number {
  if (!actions) return 0
  const variants = [type, `offsite_conversion.fb_pixel_${type}`, `omni_${type}`]
  for (const t of variants) {
    const found = actions.find((a) => a.action_type === t)
    if (found) return parseNum(found.value)
  }
  return 0
}

// Meta reporta el MISMO evento bajo varios action_type a la vez
// (ej. una compra aparece como purchase, omni_purchase y
// offsite_conversion.fb_pixel_purchase). Sumarlos duplica el resultado.
// Por cada familia se toma SOLO la primera variante presente.
const CONVERSION_FAMILIES: string[][] = [
  ['omni_purchase', 'purchase', 'offsite_conversion.fb_pixel_purchase'],
  ['lead', 'offsite_conversion.fb_pixel_lead'],
  [
    'omni_complete_registration',
    'complete_registration',
    'offsite_conversion.fb_pixel_complete_registration',
  ],
  ['onsite_conversion.messaging_conversation_started_7d'],
]

const REVENUE_FAMILY = ['omni_purchase', 'purchase', 'offsite_conversion.fb_pixel_purchase']

function firstVariantValue(actions: MetaInsightAction[], variants: string[]): number {
  for (const t of variants) {
    const found = actions.find((a) => a.action_type === t)
    if (found) return parseNum(found.value)
  }
  return 0
}

// Conversiones = compras + leads + registros + conversaciones iniciadas.
// initiate_checkout NO cuenta: es un paso intermedio, no un resultado.
export function extractConversions(actions: MetaInsightAction[] | undefined): number {
  if (!actions) return 0
  let total = 0
  for (const family of CONVERSION_FAMILIES) total += firstVariantValue(actions, family)
  return total
}

// Qué evento se está contando como "conversión" en esta fila.
// Se guarda para poder decirle al usuario qué significa el número.
const CONVERSION_EVENT_NAMES = ['purchase', 'lead', 'complete_registration', 'messaging'] as const

export function conversionEvent(actions: MetaInsightAction[] | undefined): string | null {
  if (!actions) return null
  const present: string[] = []
  CONVERSION_FAMILIES.forEach((family, i) => {
    if (firstVariantValue(actions, family) > 0) present.push(CONVERSION_EVENT_NAMES[i])
  })
  if (present.length === 0) return null
  return present.length === 1 ? present[0] : 'mixed'
}

// Resultados de campañas de Tráfico. No son conversiones: son la meta de la campaña.
export function extractLandingPageViews(actions: MetaInsightAction[] | undefined): number {
  if (!actions) return 0
  return firstVariantValue(actions, ['landing_page_view', 'omni_landing_page_view'])
}

export function extractLinkClicks(actions: MetaInsightAction[] | undefined): number {
  if (!actions) return 0
  return firstVariantValue(actions, ['link_click'])
}

export function extractRevenue(actionValues: MetaInsightAction[] | undefined): number {
  if (!actionValues) return 0
  return firstVariantValue(actionValues, REVENUE_FAMILY)
}

export function mapDeliveryStatus(effectiveStatus: string): string {
  const map: Record<string, string> = {
    ACTIVE: 'ACTIVE',
    PAUSED: 'PAUSED',
    CAMPAIGN_PAUSED: 'CAMPAIGN_PAUSED',
    ADSET_PAUSED: 'ADSET_PAUSED',
    IN_PROCESS: 'LEARNING',
    WITH_ISSUES: 'WITH_ISSUES',
    LEARNING_LIMITED: 'LEARNING_LIMITED',
  }
  return map[effectiveStatus] ?? effectiveStatus
}

export function mapObjective(objective: string): string {
  const map: Record<string, string> = {
    OUTCOME_SALES: 'OUTCOME_SALES',
    OUTCOME_LEADS: 'OUTCOME_LEADS',
    OUTCOME_TRAFFIC: 'OUTCOME_TRAFFIC',
    OUTCOME_ENGAGEMENT: 'OUTCOME_ENGAGEMENT',
    OUTCOME_AWARENESS: 'OUTCOME_AWARENESS',
    CONVERSIONS: 'OUTCOME_SALES',
    LEAD_GENERATION: 'OUTCOME_LEADS',
    LINK_CLICKS: 'OUTCOME_TRAFFIC',
    POST_ENGAGEMENT: 'OUTCOME_ENGAGEMENT',
    REACH: 'OUTCOME_AWARENESS',
    BRAND_AWARENESS: 'OUTCOME_AWARENESS',
    MESSAGES: 'OUTCOME_ENGAGEMENT',
    VIDEO_VIEWS: 'OUTCOME_AWARENESS',
  }
  return map[objective] ?? 'OUTCOME_SALES'
}

// Fecha (YYYY-MM-DD, UTC) de hace N días. Sirve como corte al leer
// ad_insights_daily: solo cuentan filas dentro de la ventana reciente.
// Se usa 1 día de margen porque la cuenta de anuncios puede ir atrás de UTC.
export function insightsCutoffDate(windowDays: number): string {
  const d = new Date()
  d.setUTCDate(d.getUTCDate() - (windowDays + 1))
  return d.toISOString().split('T')[0]
}
