import { NextRequest, NextResponse } from 'next/server'
import { getAuthUser, getMetaConnection } from '@/lib/auth'
import { createClient } from '@/lib/db/supabase/server'
import { getAccountCurrency } from '@/lib/account-currency'
import { DEFAULT_CURRENCY, normalizeCurrency } from '@/lib/currency'

const GRAPH_API = 'https://graph.facebook.com/v21.0'

interface AvailableAccount {
  account_id: string
  name: string
}

// Cuentas publicitarias a las que el token tiene acceso (para ofrecerlas con un clic).
async function discoverAccounts(token: string): Promise<AvailableAccount[]> {
  const out: AvailableAccount[] = []
  let next: string | undefined = `${GRAPH_API}/me/adaccounts?fields=account_id,name&limit=100&access_token=${token}`
  for (let page = 0; next && page < 5; page++) {
    const res: Response = await fetch(next, { cache: 'no-store' })
    const json = await res.json()
    if (json.error) break
    for (const a of json.data ?? []) {
      if (a.account_id) out.push({ account_id: `act_${a.account_id}`, name: a.name || `act_${a.account_id}` })
    }
    next = json.paging?.next
  }
  return out
}

// GET — cuentas conectadas (sin token) + cuál es la activa.
// Con ?discover=1 agrega las cuentas del token que aún no están conectadas.
export async function GET(req: NextRequest) {
  const auth = await getAuthUser()
  if ('error' in auth) return auth.error

  const supabase = await createClient()
  const { data: rows } = await supabase
    .from('meta_connections')
    .select('ad_account_id, account_name, token_status, connected_at, expires_at')
    .eq('user_id', auth.user.id)
    .order('account_name', { ascending: true })

  const active = await getMetaConnection(auth.user.id)

  // Moneda de cada cuenta (la guarda el sync con el dato real de Meta).
  const ids = (rows ?? []).map(r => r.ad_account_id as string)
  const { data: accountRows } = ids.length
    ? await supabase.from('ad_accounts').select('id, currency').in('id', ids)
    : { data: [] as { id: string; currency: string }[] }
  const currencyById = new Map((accountRows ?? []).map(a => [a.id as string, normalizeCurrency(a.currency as string)]))

  const accounts = (rows ?? []).map(r => ({
    account_id: r.ad_account_id as string,
    account_name: (r.account_name as string | null) || (r.ad_account_id as string),
    token_status: r.token_status as string,
    expires_at: r.expires_at as string | null,
    currency: currencyById.get(r.ad_account_id as string) ?? DEFAULT_CURRENCY,
    is_active: r.ad_account_id === active?.ad_account_id,
  }))
  const activeCurrency = accounts.find(a => a.is_active)?.currency ?? DEFAULT_CURRENCY

  let available: AvailableAccount[] = []
  if (active && req.nextUrl.searchParams.get('discover') === '1') {
    try {
      const connected = new Set(accounts.map(a => a.account_id))
      available = (await discoverAccounts(active.access_token)).filter(a => !connected.has(a.account_id))
    } catch {}
  }

  return NextResponse.json({
    ok: true,
    active_account_id: active?.ad_account_id ?? null,
    active_currency: activeCurrency,
    accounts,
    available,
  })
}

// PATCH — cambia la cuenta activa. Desde ese momento RLS muestra solo sus datos.
export async function PATCH(req: NextRequest) {
  const auth = await getAuthUser()
  if ('error' in auth) return auth.error

  const body = await req.json()
  const accountId: string = typeof body.accountId === 'string' ? body.accountId.trim() : ''
  if (!accountId) {
    return NextResponse.json({ ok: false, message: 'accountId es requerido' }, { status: 400 })
  }

  const supabase = await createClient()
  const { data: connection } = await supabase
    .from('meta_connections')
    .select('ad_account_id, account_name')
    .eq('user_id', auth.user.id)
    .eq('ad_account_id', accountId)
    .maybeSingle()

  if (!connection) {
    return NextResponse.json({ ok: false, message: 'Esa cuenta no está conectada' }, { status: 404 })
  }

  const { error } = await supabase
    .from('profiles')
    .update({ active_ad_account_id: accountId })
    .eq('id', auth.user.id)

  if (error) {
    console.error('[Accounts] No se pudo cambiar la cuenta activa:', error)
    return NextResponse.json({ ok: false, message: 'No se pudo cambiar de cuenta' }, { status: 500 })
  }

  return NextResponse.json({
    ok: true,
    active_account_id: accountId,
    account_name: connection.account_name || accountId,
    currency: await getAccountCurrency(supabase, accountId),
  })
}
