// AdPilot — Sincronización programada.
// La llama Vercel Cron (ver vercel.json) una vez al día. Sincroniza TODAS las
// cuentas conectadas con token activo, para que los datos no dependan de que
// alguien abra la app.
//
// Seguridad:
//   - Vercel envía "Authorization: Bearer <CRON_SECRET>". Sin ese secreto
//     exacto la ruta responde 401. (El middleware la deja pasar sin sesión.)
//   - Usa el cliente service-role, que salta RLS: fullSync filtra usuario y
//     cuenta de forma explícita en cada query.
//   - La respuesta nunca incluye tokens.
//
// Requiere en Vercel: CRON_SECRET y SUPABASE_SERVICE_ROLE_KEY. Sin ellas
// responde 503 y no hace nada.

import { timingSafeEqual } from 'crypto'
import { NextRequest, NextResponse } from 'next/server'
import { createAdminClient, isAdminClientConfigured } from '@/lib/db/supabase/admin'
import { decryptToken } from '@/lib/security/token-crypto'
import { fullSync, lastSyncOfAccount } from '@/lib/sync/sync-service'

export const dynamic = 'force-dynamic'
export const maxDuration = 60

const TIME_BUDGET_MS = 45_000          // deja margen antes del límite de la función
const MIN_HOURS_BETWEEN_SYNCS = 6      // no repetir cuentas recién sincronizadas

function isAuthorized(req: NextRequest, secret: string): boolean {
  const header = req.headers.get('authorization') ?? ''
  const expected = `Bearer ${secret}`
  const a = Buffer.from(header)
  const b = Buffer.from(expected)
  return a.length === b.length && timingSafeEqual(a, b)
}

interface AccountOutcome {
  account_id: string
  result: 'synced' | 'skipped_recent' | 'skipped_time' | 'token_problem' | 'error'
  campaigns?: number
  insights?: number
  detail?: string
}

export async function GET(req: NextRequest) {
  const secret = process.env.CRON_SECRET
  if (!secret || !isAdminClientConfigured()) {
    return NextResponse.json(
      { ok: false, error: 'Sincronización programada no configurada (faltan CRON_SECRET o SUPABASE_SERVICE_ROLE_KEY).' },
      { status: 503 }
    )
  }
  if (!isAuthorized(req, secret)) {
    return NextResponse.json({ ok: false, error: 'No autorizado' }, { status: 401 })
  }

  const startedAt = Date.now()
  const db = createAdminClient()

  const { data: connections, error } = await db
    .from('meta_connections')
    .select('user_id, ad_account_id, access_token')
    .eq('token_status', 'active')
    .order('connected_at', { ascending: true })

  if (error) {
    console.error('[Cron sync] No se pudieron leer las conexiones:', error.message)
    return NextResponse.json({ ok: false, error: 'No se pudieron leer las conexiones' }, { status: 500 })
  }

  const outcomes: AccountOutcome[] = []

  for (const c of connections ?? []) {
    const userId = c.user_id as string
    const accountId = c.ad_account_id as string

    if (Date.now() - startedAt > TIME_BUDGET_MS) {
      outcomes.push({ account_id: accountId, result: 'skipped_time' })
      continue
    }

    const last = await lastSyncOfAccount(db, userId, accountId)
    if (last && Date.now() - new Date(last).getTime() < MIN_HOURS_BETWEEN_SYNCS * 60 * 60 * 1000) {
      outcomes.push({ account_id: accountId, result: 'skipped_recent' })
      continue
    }

    let token: string
    try {
      token = decryptToken(c.access_token as string)
    } catch (err) {
      outcomes.push({ account_id: accountId, result: 'error', detail: err instanceof Error ? err.message : 'Token ilegible' })
      continue
    }

    const result = await fullSync(userId, token, accountId, { db })
    if (result.ok) {
      outcomes.push({ account_id: accountId, result: 'synced', campaigns: result.campaigns_synced, insights: result.insights_synced })
    } else {
      outcomes.push({
        account_id: accountId,
        result: result.token_problem ? 'token_problem' : 'error',
        detail: result.error,
      })
    }
  }

  const count = (r: AccountOutcome['result']) => outcomes.filter(o => o.result === r).length
  return NextResponse.json({
    ok: true,
    duration_ms: Date.now() - startedAt,
    accounts: outcomes.length,
    synced: count('synced'),
    skipped_recent: count('skipped_recent'),
    skipped_time: count('skipped_time'),
    token_problems: count('token_problem'),
    errors: count('error'),
    outcomes,
  })
}
