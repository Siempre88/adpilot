import { createClient } from '@/lib/db/supabase/server'
import { NextResponse } from 'next/server'

export interface AuthUser {
  id: string
  email: string
}

/**
 * Get authenticated user from request. Returns user or error response.
 * Use at the top of every API route.
 */
export async function getAuthUser(): Promise<{ user: AuthUser } | { error: NextResponse }> {
  const supabase = await createClient()
  const { data: { user }, error } = await supabase.auth.getUser()

  if (error || !user) {
    return {
      error: NextResponse.json(
        { ok: false, error_type: 'auth', error: 'No autenticado' },
        { status: 401 }
      ),
    }
  }

  return { user: { id: user.id, email: user.email || '' } }
}

export interface MetaConnection {
  id: string
  user_id: string
  ad_account_id: string
  access_token: string
  token_status: string
  account_name: string | null
  connected_at: string
  expires_at: string | null
}

/**
 * Conexión de Meta (token + cuenta) de la cuenta ACTIVA del usuario.
 * Un usuario puede tener varias cuentas conectadas; la activa es
 * profiles.active_ad_account_id y, si no hay, la conexión más reciente.
 * Debe coincidir con public.active_ad_account_id() (migración 006), que es
 * la que usa RLS para decidir qué datos se ven.
 */
export async function getMetaConnection(userId: string): Promise<MetaConnection | null> {
  const supabase = await createClient()
  const [{ data: profile }, { data: connections }] = await Promise.all([
    supabase.from('profiles').select('active_ad_account_id').eq('id', userId).maybeSingle(),
    supabase.from('meta_connections').select('*').eq('user_id', userId).order('connected_at', { ascending: false }),
  ])

  const list = (connections ?? []) as MetaConnection[]
  if (list.length === 0) return null

  const activeId = profile?.active_ad_account_id as string | null | undefined
  return list.find(c => c.ad_account_id === activeId) ?? list[0]
}
