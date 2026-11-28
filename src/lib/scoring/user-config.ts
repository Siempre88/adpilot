// AdPilot — Configuración de scoring por cuenta publicitaria.
// Lee las metas de account_goals (costo máximo por conversión, ROAS mínimo) y
// las fusiona sobre DEFAULT_CONFIG.
//
// Si la cuenta no tiene metas, targetCPA/targetROAS quedan en sus valores
// genéricos PERO hasUserTargetCPA/ROAS = false: el motor usa eso para no
// afirmar "ganadora", "CPA alto" ni "escalar" contra un target inventado.
// El monthly_budget se guarda como contexto pero no altera el scoring (aún).

import type { SupabaseClient } from '@supabase/supabase-js'
import { DEFAULT_CONFIG, type ScoringConfig } from './config'

export interface AccountGoals {
  target_cpa: number | null
  target_roas: number | null
  monthly_budget: number | null
}

const positive = (v: unknown): number | null => {
  const n = Number(v)
  return v != null && Number.isFinite(n) && n > 0 ? n : null
}

export async function getAccountGoals(
  supabase: SupabaseClient,
  userId: string,
  accountId: string
): Promise<AccountGoals> {
  const { data } = await supabase
    .from('account_goals')
    .select('target_cpa, target_roas, monthly_budget')
    .eq('user_id', userId)
    .eq('ad_account_id', accountId)
    .maybeSingle()

  return {
    target_cpa: positive(data?.target_cpa),
    target_roas: positive(data?.target_roas),
    monthly_budget: positive(data?.monthly_budget),
  }
}

export function scoringConfigFromGoals(goals: AccountGoals): ScoringConfig {
  const config: ScoringConfig = { ...DEFAULT_CONFIG }

  if (goals.target_cpa != null) {
    config.targetCPA = goals.target_cpa
    config.hasUserTargetCPA = true
  }

  if (goals.target_roas != null) {
    config.targetROAS = goals.target_roas
    config.scaleMinROAS = goals.target_roas // solo proponer escalar si alcanza la meta del usuario
    config.hasUserTargetROAS = true
  }

  return config
}

export async function getUserScoringConfig(
  supabase: SupabaseClient,
  userId: string,
  accountId: string
): Promise<ScoringConfig> {
  return scoringConfigFromGoals(await getAccountGoals(supabase, userId, accountId))
}
