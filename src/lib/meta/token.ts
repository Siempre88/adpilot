// AdPilot — Meta layer: validación y canje de tokens. Server-only.

import { explainMetaError, type GraphError } from './errors'

const GRAPH_API = 'https://graph.facebook.com/v21.0'

export interface TokenCheck {
  valid: boolean
  /** Mensaje en español cuando no es válido. */
  message?: string
  tokenStatus?: 'expired' | 'invalid'
  /** Fecha real de vencimiento según Meta. null = no vence. */
  expiresAt: string | null
}

export async function debugToken(token: string): Promise<TokenCheck> {
  const res = await fetch(`${GRAPH_API}/debug_token?input_token=${token}&access_token=${token}`, { cache: 'no-store' })
  const json = await res.json()

  if (json.error) {
    const explained = explainMetaError(json.error as GraphError)
    return { valid: false, message: explained.message, tokenStatus: explained.tokenStatus ?? 'invalid', expiresAt: null }
  }

  const data = json.data
  const expiresAt = data?.expires_at ? new Date(data.expires_at * 1000).toISOString() : null

  if (!data?.is_valid) {
    // debug_token trae el motivo en data.error cuando el token ya no sirve
    const explained = data?.error
      ? explainMetaError({ message: data.error.message, code: data.error.code, error_subcode: data.error.subcode })
      : null
    return {
      valid: false,
      message: explained?.message ?? 'Tu token de Meta venció. Genera un token nuevo y pégalo en Configuración.',
      tokenStatus: explained?.tokenStatus ?? 'expired',
      expiresAt,
    }
  }

  return { valid: true, expiresAt }
}

export function canExchangeTokens(): boolean {
  return Boolean(process.env.META_APP_ID && process.env.META_APP_SECRET)
}

/**
 * Canjea un token corto (~1 hora, el del Graph API Explorer) por uno de larga
 * duración (~60 días). Requiere META_APP_ID y META_APP_SECRET en el servidor,
 * y que el token haya sido generado por ESA misma app.
 *
 * Devuelve null si no está configurado o si Meta rechaza el canje: en ese caso
 * se sigue usando el token original, sin romper la conexión.
 */
export async function exchangeForLongLivedToken(shortToken: string): Promise<string | null> {
  const appId = process.env.META_APP_ID
  const appSecret = process.env.META_APP_SECRET
  if (!appId || !appSecret) return null

  try {
    const url = new URL(`${GRAPH_API}/oauth/access_token`)
    url.searchParams.set('grant_type', 'fb_exchange_token')
    url.searchParams.set('client_id', appId)
    url.searchParams.set('client_secret', appSecret)
    url.searchParams.set('fb_exchange_token', shortToken)

    const res = await fetch(url.toString(), { cache: 'no-store' })
    const json = await res.json()
    if (json.error || typeof json.access_token !== 'string') {
      console.error('[Meta] No se pudo canjear el token:', json.error?.message ?? 'respuesta sin access_token')
      return null
    }
    return json.access_token
  } catch (err) {
    console.error('[Meta] Error de red al canjear el token:', err instanceof Error ? err.message : err)
    return null
  }
}
