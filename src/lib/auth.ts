import { createClient } from '@/lib/db/supabase/server'
import { NextResponse } from 'next/server'
import {
  decryptToken,
  encryptToken,
  isEncryptedToken,
  isTokenEncryptionEnabled,
} from '@/lib/security/token-crypto'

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
  const row = list.find(c => c.ad_account_id === activeId) ?? list[0]

  // access_token viaja en claro SOLO dentro del servidor. En la base va cifrado.
  const stored = row.access_token
  try {
    const plain = decryptToken(stored)

    // Tokens guardados antes de existir la clave: se cifran ahora (todas las
    // cuentas del usuario, no solo la activa).
    if (isTokenEncryptionEnabled()) {
      for (const c of list) {
        if (!c.access_token || isEncryptedToken(c.access_token)) continue
        const { error } = await supabase
          .from('meta_connections')
          .update({ access_token: encryptToken(c.access_token) })
          .eq('id', c.id)
        if (error) console.error('[Auth] No se pudo cifrar el token guardado:', error.message)
      }
    }

    return { ...row, access_token: plain }
  } catch (err) {
    // Clave ausente o distinta: el token no se puede usar. Se trata como
    // expirado para que la app pida uno nuevo en vez de fallar sin explicación.
    console.error('[Auth] Token de Meta ilegible:', err instanceof Error ? err.message : err)
    return { ...row, access_token: '', token_status: 'expired' }
  }
}
