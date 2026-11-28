// AdPilot — Moneda de una cuenta publicitaria, leída de ad_accounts. Server-only.
// La escribe el sync con el dato real de Meta (ver sync-service / getAccountInfo).

import type { SupabaseClient } from '@supabase/supabase-js'
import { DEFAULT_CURRENCY, normalizeCurrency } from '@/lib/currency'

export async function getAccountCurrency(supabase: SupabaseClient, accountId: string | null | undefined): Promise<string> {
  if (!accountId) return DEFAULT_CURRENCY
  const { data } = await supabase.from('ad_accounts').select('currency').eq('id', accountId).maybeSingle()
  return normalizeCurrency(data?.currency as string | null | undefined)
}

/**
 * Moneda de la cuenta ACTIVA del usuario de la sesión.
 * Usa public.active_ad_account_id() (migración 006), la misma función con la
 * que RLS decide qué datos se ven, para que moneda y datos sean de la misma cuenta.
 */
export async function getActiveCurrency(supabase: SupabaseClient): Promise<string> {
  const { data: accountId } = await supabase.rpc('active_ad_account_id')
  return getAccountCurrency(supabase, typeof accountId === 'string' ? accountId : null)
}
