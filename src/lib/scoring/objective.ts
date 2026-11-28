// AdPilot — Scoring: qué mide cada campaña según su objetivo.
//
// Una campaña se evalúa contra LO QUE SE LE PIDIÓ a Meta. Una campaña de
// Tráfico optimiza visitas: tener 0 conversiones no significa que la landing
// falle, significa que esa campaña no mide conversiones. Juzgarla como si fuera
// de Ventas produce recomendaciones falsas ("revisar landing", "pausar").

import type { MetricSet } from './types'

export type ObjectiveKind = 'sales' | 'leads' | 'traffic' | 'engagement' | 'awareness' | 'app' | 'unknown'

const OBJECTIVE_KIND: Record<string, ObjectiveKind> = {
  // ODAX (actual)
  OUTCOME_SALES: 'sales',
  OUTCOME_LEADS: 'leads',
  OUTCOME_TRAFFIC: 'traffic',
  OUTCOME_ENGAGEMENT: 'engagement',
  OUTCOME_AWARENESS: 'awareness',
  OUTCOME_APP_PROMOTION: 'app',
  // Legacy
  CONVERSIONS: 'sales',
  PRODUCT_CATALOG_SALES: 'sales',
  STORE_VISITS: 'sales',
  LEAD_GENERATION: 'leads',
  LINK_CLICKS: 'traffic',
  POST_ENGAGEMENT: 'engagement',
  PAGE_LIKES: 'engagement',
  EVENT_RESPONSES: 'engagement',
  MESSAGES: 'engagement',
  VIDEO_VIEWS: 'awareness',
  REACH: 'awareness',
  BRAND_AWARENESS: 'awareness',
  APP_INSTALLS: 'app',
}

export function objectiveKind(objective: string | null | undefined): ObjectiveKind {
  if (!objective) return 'unknown'
  return OBJECTIVE_KIND[objective.toUpperCase()] ?? 'unknown'
}

const KIND_LABEL: Record<ObjectiveKind, string> = {
  sales: 'Ventas',
  leads: 'Clientes potenciales',
  traffic: 'Tráfico',
  engagement: 'Interacción',
  awareness: 'Reconocimiento',
  app: 'App',
  unknown: 'Sin objetivo',
}

export function objectiveLabel(kind: ObjectiveKind): string {
  return KIND_LABEL[kind]
}

/**
 * ¿Tiene sentido exigirle conversiones a esta campaña?
 * Sí si su objetivo es de conversión, o si —sea cual sea el objetivo— Meta ya
 * reportó conversiones (hay un evento medido). En cualquier otro caso un 0 en
 * conversiones NO es evidencia de nada.
 */
export function measuresConversions(kind: ObjectiveKind, m: Pick<MetricSet, 'conversions' | 'hasRevenue'>): boolean {
  if (m.conversions > 0 || m.hasRevenue) return true
  return kind === 'sales' || kind === 'leads' || kind === 'app'
}

// ─── Resultado principal de la campaña (lo que se muestra como "Resultado") ───

export interface CampaignResult {
  /** Qué se está contando. */
  label: string
  /** Cuántos. null = la campaña no reporta un resultado medible. */
  count: number | null
  /** Costo por resultado. null si count es 0 o null. */
  cost: number | null
  /** Nombre de la unidad para "costo por ___". */
  unit: string
}

const CONVERSION_EVENT_LABEL: Record<string, string> = {
  purchase: 'compras',
  lead: 'clientes potenciales',
  complete_registration: 'registros',
  messaging: 'conversaciones',
  mixed: 'conversiones',
}

export function conversionEventLabel(event: string | null | undefined): string {
  if (!event) return 'conversiones'
  return CONVERSION_EVENT_LABEL[event] ?? 'conversiones'
}

export function campaignResult(
  kind: ObjectiveKind,
  m: Pick<MetricSet, 'spend' | 'clicks' | 'conversions' | 'hasRevenue' | 'landingPageViews' | 'linkClicks'>,
  conversionEvent?: string | null
): CampaignResult {
  const per = (n: number) => (n > 0 ? Math.round((m.spend / n) * 100) / 100 : null)

  if (measuresConversions(kind, m)) {
    const label = conversionEventLabel(conversionEvent)
    return { label, count: m.conversions, cost: per(m.conversions), unit: label === 'conversiones' ? 'conversión' : singular(label) }
  }

  if (kind === 'traffic') {
    if (m.landingPageViews > 0) {
      return { label: 'visitas a la página', count: m.landingPageViews, cost: per(m.landingPageViews), unit: 'visita' }
    }
    const clicks = m.linkClicks > 0 ? m.linkClicks : m.clicks
    return { label: 'clics al enlace', count: clicks, cost: per(clicks), unit: 'clic' }
  }

  // Interacción / reconocimiento / desconocido: no hay un "resultado" comparable.
  return { label: 'sin resultado medible', count: null, cost: null, unit: 'resultado' }
}

function singular(plural: string): string {
  const map: Record<string, string> = {
    compras: 'compra',
    'clientes potenciales': 'cliente potencial',
    registros: 'registro',
    conversaciones: 'conversación',
  }
  return map[plural] ?? plural
}
