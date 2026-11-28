// AdPilot — Scoring: score 0-100 + confidence.
// Función pura sobre MetricSet + clasificación.
// CTR 30 + CPC eff 20 + Spend eff 15 + Conv 20 + Freq 15 = 100.
// Penaliza losers (≤25), learning/no_data (≤50).

import type { CampaignClassification, MetricSet, ScoreResult, RecommendationConfidence } from './types'

export interface ScoreOptions {
  /** Hay conversiones pero no se sabe si son rentables: la nota no puede ser de "ganadora". */
  profitabilityUnknown?: boolean
  /** Unidades de la moneda de la cuenta por 1 USD. Los umbrales de la nota están en dólares. */
  moneyScale?: number
}

export function calculateScore(
  m: MetricSet,
  classification: CampaignClassification,
  opts: ScoreOptions = {}
): ScoreResult {
  if (classification === 'no_data') {
    return { score: 0, confidence: 'low' }
  }

  // CTR (0-30)
  const ctrScore = Math.min(30, (m.ctr / 3) * 30)

  // Los umbrales de dinero están escritos en dólares: se comparan montos
  // llevados a esa escala (el ROAS y el CTR no dependen de la moneda).
  const scale = opts.moneyScale && opts.moneyScale > 0 ? opts.moneyScale : 1
  const cpcUsd = m.cpc / scale
  const spendUsd = m.spend / scale

  // CPC efficiency (0-20)
  const cpcScore =
    cpcUsd <= 0.01 ? 20 :
    cpcUsd <= 0.05 ? 18 :
    cpcUsd <= 0.50 ? 15 :
    cpcUsd <= 1.50 ? 10 :
    cpcUsd <= 3 ? 5 : 0

  // Spend efficiency (0-15)
  let spendScore = 0
  if (m.hasRevenue && m.roas > 0) {
    spendScore = Math.min(15, (m.roas / 3) * 15)
  } else if (m.conversions > 0 && m.spend > 0) {
    const convPerDollar = m.conversions / spendUsd
    spendScore = Math.min(15, convPerDollar * 15)
  } else if (m.ctr > 2) {
    spendScore = 10
  }

  // Conversions (0-20)
  const convScore =
    m.conversions > 0 ? Math.min(20, (m.conversions / 10) * 20) :
    m.ctr > 3 ? 10 : 0

  // Frequency health (0-15) — penaliza saturación
  const freqScore =
    m.frequency <= 1.5 ? 15 :
    m.frequency <= 2.0 ? 12 :
    m.frequency <= 2.5 ? 8 :
    m.frequency <= 3.0 ? 4 : 0

  let total = Math.round(ctrScore + cpcScore + spendScore + convScore + freqScore)

  // Cap by classification
  if (classification === 'loser') total = Math.min(total, 25)
  if (classification === 'learning' || classification === 'new') total = Math.min(total, 50)
  // Sin saber cuánto vale una conversión, la nota no puede pasar a zona verde (70+).
  if (opts.profitabilityUnknown) total = Math.min(total, 69)

  return {
    score: Math.max(0, Math.min(100, total)),
    confidence: scoreConfidence(m, spendUsd),
  }
}

// Confidence basada en volumen de datos.
// Más spend + impresiones + clicks + conversiones = más confianza en el score.
function scoreConfidence(m: MetricSet, spendUsd: number): RecommendationConfidence {
  let points = 0
  if (spendUsd >= 5) points += 1
  if (spendUsd >= 15) points += 1
  if (spendUsd >= 30) points += 1
  if (m.impressions >= 1000) points += 1
  if (m.impressions >= 5000) points += 1
  if (m.impressions >= 10000) points += 1
  if (m.clicks >= 50) points += 1
  if (m.clicks >= 200) points += 1
  if (m.clicks >= 500) points += 1
  if (m.conversions >= 1) points += 1

  if (points >= 7) return 'high'
  if (points >= 4) return 'medium'
  return 'low'
}
