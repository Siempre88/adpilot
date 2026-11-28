import { NextResponse } from 'next/server'
import { getAuthUser, getMetaConnection } from '@/lib/auth'
import { fullSync, checkSyncRateLimit } from '@/lib/sync/sync-service'

export async function POST() {
  const auth = await getAuthUser()
  if ('error' in auth) return auth.error

  const connection = await getMetaConnection(auth.user.id)
  if (!connection) {
    return NextResponse.json({ ok: false, error: 'No hay cuenta de Meta conectada' }, { status: 400 })
  }
  if (!connection.access_token) {
    return NextResponse.json({ ok: false, error: 'No se pudo leer tu token de Meta. Pega uno nuevo en Configuración.' }, { status: 401 })
  }

  // Rate limit
  const rateCheck = await checkSyncRateLimit(auth.user.id)
  if (!rateCheck.allowed) {
    return NextResponse.json({
      ok: false,
      rate_limited: true,
      error: `Acabas de sincronizar. Podrás volver a hacerlo en ${rateCheck.waitSeconds} segundos.`,
    }, { status: 429 })
  }

  const result = await fullSync(auth.user.id, connection.access_token, connection.ad_account_id)
  return NextResponse.json(result, { status: result.ok ? 200 : result.token_problem ? 401 : 500 })
}
