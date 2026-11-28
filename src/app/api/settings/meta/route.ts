import { NextRequest, NextResponse } from 'next/server'
import { getAuthUser, getMetaConnection } from '@/lib/auth'
import { createClient } from '@/lib/db/supabase/server'
import { explainMetaError } from '@/lib/meta/errors'
import { debugToken, exchangeForLongLivedToken } from '@/lib/meta/token'
import { encryptToken } from '@/lib/security/token-crypto'
import { normalizeCurrency } from '@/lib/currency'

const GRAPH_API = 'https://graph.facebook.com/v21.0'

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
      const status = check.tokenStatus ?? 'expired'
      const supabase = await createClient()
      await supabase.from('meta_connections').update({ token_status: status }).eq('id', connection.id)
      return NextResponse.json({
        status,
        account_id: connection.ad_account_id,
        account_name: connection.account_name,
        message: check.message ?? 'Tu token de Meta venció. Genera un token nuevo y pégalo abajo.',
      })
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
    let check = await debugToken(token)
    if (!check.valid) {
      const message = tokenIsNew
        ? (check.message ?? 'Ese token no es válido.')
        : 'El token guardado ya no sirve. Pega un token nuevo para agregar la cuenta.'
      return NextResponse.json({ ok: false, status: check.tokenStatus ?? 'invalid', message }, { status: 401 })
    }

    // Token recién pegado: se intenta canjear por uno de larga duración (~60 días).
    // Solo funciona si META_APP_ID/SECRET están configurados y el token es de esa app;
    // si no, se sigue con el token tal cual.
    let exchanged = false
    if (tokenIsNew) {
      const longLived = await exchangeForLongLivedToken(token)
      if (longLived && longLived !== token) {
        const longCheck = await debugToken(longLived)
        if (longCheck.valid) {
          token = longLived
          check = longCheck
          exchanged = true
        }
      }
    }

    // ¿El token puede leer esta cuenta?
    const accRes = await fetch(`${GRAPH_API}/${accountId}/campaigns?fields=id&limit=1&access_token=${token}`, { cache: 'no-store' })
    const accJson = await accRes.json()
    if (accJson.error) {
      return NextResponse.json({ ok: false, status: 'invalid', message: explainMetaError(accJson.error).message }, { status: 403 })
    }

    // Nombre, moneda y zona horaria reales de la cuenta. La moneda importa
    // desde el primer momento: todos los montos de Meta vienen en ella.
    let accountName = accountId
    let accountCurrency: string | null = null
    let accountTimezone: string | null = null
    try {
      const infoRes = await fetch(`${GRAPH_API}/${accountId}?fields=name,currency,timezone_name&access_token=${token}`, { cache: 'no-store' })
      const info = await infoRes.json()
      if (info.name) accountName = info.name
      if (typeof info.currency === 'string') accountCurrency = info.currency
      if (typeof info.timezone_name === 'string') accountTimezone = info.timezone_name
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

    // Ficha de la cuenta con su moneda (el sync la mantiene al día después).
    {
      const account: Record<string, unknown> = { id: accountId, user_id: auth.user.id, name: accountName, updated_at: now }
      if (accountCurrency) account.currency = accountCurrency
      if (accountTimezone) account.timezone = accountTimezone
      const { data: existingAccount } = await supabase.from('ad_accounts').select('id').eq('id', accountId).maybeSingle()
      const { error: accountError } = existingAccount
        ? await supabase.from('ad_accounts').update(account).eq('id', accountId)
        : await supabase.from('ad_accounts').insert(account)
      if (accountError) console.error('[Settings] No se pudo guardar la ficha de la cuenta:', accountError.message)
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
      currency: normalizeCurrency(accountCurrency),
      expires: check.expiresAt,
      message: exchanged
        ? `Cuenta ${accountName} conectada. El token se extendió a larga duración.`
        : `Cuenta ${accountName} conectada`,
    })
  } catch {
    return NextResponse.json({ ok: false, status: 'invalid', message: 'Error al conectar' }, { status: 500 })
  }
}
