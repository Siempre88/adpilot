import { NextRequest, NextResponse } from 'next/server'
import { getAuthUser, getMetaConnection } from '@/lib/auth'
import { createClient } from '@/lib/db/supabase/server'
import { encryptToken } from '@/lib/security/token-crypto'

const GRAPH_API = 'https://graph.facebook.com/v21.0'

async function debugToken(token: string): Promise<{ valid: boolean; error?: string; expiresAt: string | null }> {
  const res = await fetch(`${GRAPH_API}/debug_token?input_token=${token}&access_token=${token}`, { cache: 'no-store' })
  const json = await res.json()
  if (json.error) return { valid: false, error: json.error.message, expiresAt: null }
  return {
    valid: Boolean(json.data?.is_valid),
    expiresAt: json.data?.expires_at ? new Date(json.data.expires_at * 1000).toISOString() : null,
  }
}

// GET — estado de la conexión de la cuenta ACTIVA
export async function GET() {
  const auth = await getAuthUser()
  if ('error' in auth) return auth.error

  const connection = await getMetaConnection(auth.user.id)
  if (!connection) {
    return NextResponse.json({ status: 'missing', account_id: null, message: 'No hay cuenta conectada' })
  }
  if (!connection.access_token) {
    return NextResponse.json({
      status: 'expired',
      account_id: connection.ad_account_id,
      account_name: connection.account_name,
      message: 'No se pudo leer el token guardado. Pega un token nuevo.',
    })
  }

  try {
    const check = await debugToken(connection.access_token)
    if (!check.valid) {
      const supabase = await createClient()
      await supabase.from('meta_connections').update({ token_status: 'expired' }).eq('id', connection.id)
      return NextResponse.json({ status: 'expired', account_id: connection.ad_account_id, account_name: connection.account_name, message: 'Token expirado' })
    }

    return NextResponse.json({
      status: 'connected',
      account_id: connection.ad_account_id,
      account_name: connection.account_name,
      expires: check.expiresAt,
      message: 'Conectado correctamente',
    })
  } catch {
    return NextResponse.json({ status: 'invalid', account_id: connection.ad_account_id, message: 'Error al validar' })
  }
}

// POST — conecta una cuenta (nueva o existente) y la deja como activa.
// `token` es opcional si el usuario ya tiene otra cuenta conectada: el token
// es del usuario de Facebook, así que sirve para todas sus cuentas.
export async function POST(req: NextRequest) {
  const auth = await getAuthUser()
  if ('error' in auth) return auth.error

  const body = await req.json()
  const accountId: string = typeof body.accountId === 'string' ? body.accountId.trim() : ''
  let token: string = typeof body.token === 'string' ? body.token.trim() : ''
  const tokenIsNew = Boolean(token)

  if (!accountId) {
    return NextResponse.json({ ok: false, status: 'invalid', message: 'El Account ID es requerido' }, { status: 400 })
  }
  if (!/^act_\d+$/.test(accountId)) {
    return NextResponse.json({ ok: false, status: 'invalid', message: 'Account ID debe tener el formato act_ seguido de números' }, { status: 400 })
  }

  if (!token) {
    const existing = await getMetaConnection(auth.user.id)
    if (!existing) {
      return NextResponse.json({ ok: false, status: 'invalid', message: 'Token y Account ID son requeridos' }, { status: 400 })
    }
    if (!existing.access_token) {
      return NextResponse.json({ ok: false, status: 'expired', message: 'No se pudo leer el token guardado. Pega un token nuevo para agregar la cuenta.' }, { status: 401 })
    }
    token = existing.access_token
  }

  try {
    const check = await debugToken(token)
    if (check.error) {
      return NextResponse.json({ ok: false, status: 'invalid', message: `Token inválido: ${check.error}` }, { status: 401 })
    }
    if (!check.valid) {
      const message = tokenIsNew ? 'Token expirado' : 'El token guardado expiró. Pega un token nuevo para agregar la cuenta.'
      return NextResponse.json({ ok: false, status: 'expired', message }, { status: 401 })
    }

    // ¿El token puede leer esta cuenta?
    const accRes = await fetch(`${GRAPH_API}/${accountId}/campaigns?fields=id&limit=1&access_token=${token}`, { cache: 'no-store' })
    const accJson = await accRes.json()
    if (accJson.error) {
      return NextResponse.json({ ok: false, status: 'invalid', message: `No se puede acceder a la cuenta: ${accJson.error.message}` }, { status: 403 })
    }

    let accountName = accountId
    try {
      const nameRes = await fetch(`${GRAPH_API}/${accountId}?fields=name&access_token=${token}`, { cache: 'no-store' })
      const nameJson = await nameRes.json()
      if (nameJson.name) accountName = nameJson.name
    } catch {}

    const supabase = await createClient()
    const now = new Date().toISOString()
    // En la base el token va cifrado (si hay clave configurada en el servidor).
    const storedToken = encryptToken(token)
    const { error: dbError } = await supabase.from('meta_connections').upsert({
      user_id: auth.user.id,
      ad_account_id: accountId,
      access_token: storedToken,
      token_status: 'active',
      account_name: accountName,
      connected_at: now,
      expires_at: check.expiresAt,
    }, { onConflict: 'user_id,ad_account_id' })

    if (dbError) {
      console.error('[Settings] DB error:', dbError)
      return NextResponse.json({ ok: false, status: 'invalid', message: 'Error al guardar conexión' }, { status: 500 })
    }

    // La cuenta recién conectada pasa a ser la activa.
    const { error: activeError } = await supabase
      .from('profiles')
      .update({ active_ad_account_id: accountId })
      .eq('id', auth.user.id)
    if (activeError) console.error('[Settings] No se pudo fijar la cuenta activa:', activeError)

    // Token nuevo: se propaga a las demás cuentas que ese token también puede leer,
    // para no tener que pegarlo una vez por cuenta cuando expira.
    if (tokenIsNew) {
      const { data: others } = await supabase
        .from('meta_connections')
        .select('id, ad_account_id')
        .eq('user_id', auth.user.id)
        .neq('ad_account_id', accountId)

      for (const other of others ?? []) {
        try {
          const r = await fetch(`${GRAPH_API}/${other.ad_account_id}?fields=id&access_token=${token}`, { cache: 'no-store' })
          const j = await r.json()
          if (j.error) continue
          await supabase
            .from('meta_connections')
            .update({ access_token: encryptToken(token), token_status: 'active', expires_at: check.expiresAt })
            .eq('id', other.id)
        } catch {}
      }
    }

    return NextResponse.json({
      ok: true,
      status: 'connected',
      account_id: accountId,
      account_name: accountName,
      expires: check.expiresAt,
      message: `Cuenta ${accountName} conectada`,
    })
  } catch {
    return NextResponse.json({ ok: false, status: 'invalid', message: 'Error al conectar' }, { status: 500 })
  }
}
