// AdPilot — Scoring: clasificación de campañas (rules-first).
// Función pura sobre MetricSet → winner | healthy | at_risk | loser | learning | no_data.
//
// Dos principios:
//  1. Sin datos suficientes no se juzga (learning), aunque los ratios se vean bien o mal.
//  2. Cada campaña se mide contra su objetivo. Solo se le exigen conversiones
//     a las campañas que miden conversiones (ver objective.ts).

import { DEFAULT_CONFIG, type ScoringConfig } from './config'
import { measuresConversions, type ObjectiveKind } from './objective'
import type { CampaignClassification, MetricSet } from './types'

/** ¿Hay datos suficientes para emitir una decisión? */
export function hasEnoughData(m: MetricSet, config: ScoringConfig = DEFAULT_CONFIG): boolean {
  if (m.spend === 0 && m.impressions === 0) return false
  if (m.spend < config.newCampaignMaxSpend) return false
  if (m.impressions < config.learningMinImpressions && m.spend < 15 * config.moneyScale) return false
  // Un gasto ya alto justifica decidir aunque sean pocos días.
  if (m.spend >= config.zombieMinSpendStrict) return true
  return m.daysCovered >= config.minDaysForDecision && m.spend >= config.minSpendForDecision
}

/**
 * Hay conversiones pero no se sabe si son rentables: no hay ingresos medidos
 * (ROAS) y el usuario no definió su costo máximo por conversión.
 * En ese caso la campaña no puede llamarse "ganadora" ni proponerse escalar.
 */
export function profitabilityUnknown(
  m: MetricSet,
  config: ScoringConfig = DEFAULT_CONFIG,
  objective: ObjectiveKind = 'unknown'
): boolean {
  if (m.hasRevenue) return false
  if (!measuresConversions(objective, m)) return false
  if (m.conversions === 0) return false
  return !config.hasUserTargetCPA
}

export function classifyCampaign(
  m: MetricSet,
  config: ScoringConfig = DEFAULT_CONFIG,
  objective: ObjectiveKind = 'unknown'
): CampaignClassification {
  // No data at all (campaña recién creada, no ha gastado nada)
  if (m.spend === 0 && m.impressions === 0) return 'no_data'

  // Learning: todavía no hay señal suficiente para juzgar
  if (!hasEnoughData(m, config)) return 'learning'

  // Revenue-tracked: ROAS-based
  if (m.hasRevenue) {
    if (m.roas >= config.targetROAS * 1.5) return 'winner'
    if (m.roas >= config.targetROAS) return 'healthy'
    if (m.roas >= 1.0) return 'at_risk'
    return 'loser'
  }

  // Mide conversiones pero sin ingresos: se juzga por costo por conversión.
  if (measuresConversions(objective, m)) {
    if (m.conversions === 0) {
      return m.spend > config.zombieMinSpend ? 'loser' : 'at_risk'
    }
    if (config.hasUserTargetCPA) {
      if (m.cpa <= config.targetCPA * 0.7) return 'winner'
      if (m.cpa <= config.targetCPA) return 'healthy'
      if (m.cpa <= config.targetCPA * config.highCPAFactor) return 'at_risk'
      return 'loser'
    }
    // Sin meta de costo: los ratios de clic dicen si el anuncio atrae, no si
    // el negocio gana. Se clasifica por CTR pero con tope en "saludable".
    const byClicks = classifyByClicks(m, config)
    return byClicks === 'winner' ? 'healthy' : byClicks
  }

  // No mide conversiones (tráfico, interacción, reconocimiento): CTR/CPC.
  return classifyByClicks(m, config)
}

function classifyByClicks(m: MetricSet, config: ScoringConfig): CampaignClassification {
  const s = config.moneyScale // los umbrales de CPC y gasto están escritos en dólares
  if (m.ctr >= 3.0 && m.cpc < 0.10 * s) return 'winner'
  if (m.ctr >= 1.5 && m.cpc < 0.50 * s) return 'winner'
  if (m.ctr >= config.minCTR) return 'healthy'
  if (m.ctr >= config.minCTR * 0.5) return 'at_risk'
  if (m.spend > 10 * s) return 'loser'
  return 'at_risk'
}
