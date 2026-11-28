// AdPilot — Scoring config: thresholds determinísticos.
// Los valores de DEFAULT_CONFIG están pensados en DÓLARES. Para una cuenta en
// otra moneda se pasan por withCurrency(), que escala los umbrales de dinero.

import { DEFAULT_CURRENCY, formatAmount, moneyScale, normalizeCurrency } from '@/lib/currency'

export interface ScoringConfig {
  // Targets (lo que se considera "saludable")
  targetCPA: number              // $ máximo aceptable por conversión
  targetROAS: number             // ROAS mínimo para considerar saludable
  minCTR: number                 // % CTR mínimo
  maxFrequency: number           // exposiciones máximas antes de fatiga

  // Umbrales para señales
  zombieMinSpend: number         // $ gastados antes de marcar zombie
  zombieMinSpendStrict: number   // $ aún más alto = critical
  scaleMinSpend: number          // $ mínimo antes de proponer escalar
  scaleMinROAS: number           // ROAS mínimo para escalar
  scaleMinScore: number          // score mínimo para escalar
  fatigueFrequencyMin: number    // frecuencia que dispara fatiga
  fatigueCTRMax: number          // CTR debajo del cual + fatigueFreq = fatiga
  highCPAFactor: number          // CPA real / target × este factor = high_cpa
  newCampaignMaxSpend: number    // bajo esto = "new/learning"
  learningMinImpressions: number // mínimo para salir de learning

  // Datos mínimos antes de emitir una decisión
  minDaysForDecision: number     // días con entrega en la ventana
  minSpendForDecision: number    // $ gastados en la ventana

  // ¿Las metas las definió el usuario? Si no, targetCPA/targetROAS son valores
  // genéricos y NO se puede afirmar que una campaña es rentable o cara.
  hasUserTargetCPA: boolean
  hasUserTargetROAS: boolean

  // Moneda de la cuenta. Todos los montos de las métricas vienen en ella.
  currency: string
  /** Unidades de la moneda por 1 USD (aprox). Escala los umbrales escritos en dólares. */
  moneyScale: number
}

export const DEFAULT_CONFIG: ScoringConfig = {
  targetCPA: 15,
  targetROAS: 2.0,
  minCTR: 0.8,
  maxFrequency: 2.5,
  zombieMinSpend: 20,
  zombieMinSpendStrict: 50,
  scaleMinSpend: 30,
  scaleMinROAS: 2.5,
  scaleMinScore: 70,
  fatigueFrequencyMin: 2.5,
  fatigueCTRMax: 1.0,
  highCPAFactor: 1.5,
  newCampaignMaxSpend: 5,
  learningMinImpressions: 1000,
  minDaysForDecision: 2,
  minSpendForDecision: 10,
  hasUserTargetCPA: false,
  hasUserTargetROAS: false,
  currency: DEFAULT_CURRENCY,
  moneyScale: 1,
}

/**
 * Adapta una config a la moneda de la cuenta: escala los umbrales de dinero.
 * La meta de costo del usuario (targetCPA con hasUserTargetCPA) NO se escala:
 * el usuario ya la escribió en la moneda de su cuenta.
 * Debe llamarse una sola vez, sobre una config aún en dólares.
 */
export function withCurrency(config: ScoringConfig, currency: string | null | undefined): ScoringConfig {
  const code = normalizeCurrency(currency)
  const scale = moneyScale(code)
  return {
    ...config,
    currency: code,
    moneyScale: scale,
    targetCPA: config.hasUserTargetCPA ? config.targetCPA : config.targetCPA * scale,
    zombieMinSpend: config.zombieMinSpend * scale,
    zombieMinSpendStrict: config.zombieMinSpendStrict * scale,
    scaleMinSpend: config.scaleMinSpend * scale,
    newCampaignMaxSpend: config.newCampaignMaxSpend * scale,
    minSpendForDecision: config.minSpendForDecision * scale,
  }
}

/** Monto en la moneda de la cuenta, para los textos del motor. */
export function money(config: ScoringConfig, value: number, decimals = 2): string {
  return formatAmount(value, config.currency, decimals)
}
