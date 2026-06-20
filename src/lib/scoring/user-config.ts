// AdPilot — Configuración de scoring personalizada por usuario.
// Lee las metas del perfil (target_cpa, target_roas) y las fusiona sobre
// DEFAULT_CONFIG. Si el usuario no definió metas, devuelve los defaults.
// El monthly_budget se guarda como contexto pero no altera el scoring (aún).

import type { SupabaseClient } from '@supabase/supabase-js'
import { DEFAULT_CONFIG, type ScoringConfig } from './config'

export async function getUserScoringConfig(
  supabase: SupabaseClient,
  userId: string
): Promise<ScoringConfig> {
  const { data } = await supabase
    .from('profiles')
    .select('target_cpa, target_roas')
    .eq('id', userId)
    .single()

  if (!data) return DEFAULT_CONFIG

  const config: ScoringConfig = { ...DEFAULT_CONFIG }

  const cpa = Number(data.target_cpa)
  if (Number.isFinite(cpa) && cpa > 0) {
    config.targetCPA = cpa
  }

  const roas = Number(data.target_roas)
  if (Number.isFinite(roas) && roas > 0) {
    config.targetROAS = roas
    config.scaleMinROAS = roas // solo proponer escalar si alcanza la meta del usuario
  }

  return config
}
