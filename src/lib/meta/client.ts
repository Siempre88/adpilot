// AdPilot — Meta layer: cliente HTTP a Graph API.
// Solo lectura, sin lógica de negocio. Server-only (token NUNCA al frontend).
//
// IMPORTANTE: las credenciales se pasan EXPLÍCITAS en cada llamada.
// Nunca guardar token/cuenta en variables de módulo: en serverless varias
// requests comparten la misma instancia y un usuario terminaría leyendo
// la cuenta de otro.

import { explainMetaError, MetaAuthError, type GraphError } from './errors'
import type { DatePreset, MetaCampaign, MetaInsight } from './types'

export { MetaAuthError }

const GRAPH_API_VERSION = 'v21.0'
const GRAPH_API_BASE = `https://graph.facebook.com/${GRAPH_API_VERSION}`
const MAX_PAGES = 20

export interface MetaCredentials {
  token: string
  accountId: string
}

interface GraphPage<T> {
  data?: T[]
  paging?: { next?: string }
  error?: GraphError
}

function assertCredentials(creds: MetaCredentials): void {
  if (!creds?.token || !creds?.accountId) {
    throw new Error('No Meta credentials available. Connect your account in Settings.')
  }
}

// El mensaje que se lanza ya va en español y dice qué hacer (ver errors.ts).
// El original de Meta queda solo en el log del servidor.
function throwGraphError(error: GraphError): never {
  console.error('[Meta Ads API Error]', { code: error.code, subcode: error.error_subcode, message: error.message })
  const explained = explainMetaError(error)
  if (explained.tokenStatus) throw new MetaAuthError(explained.message, explained.tokenStatus)
  throw new Error(explained.message)
}

async function fetchPage<T>(url: string): Promise<GraphPage<T>> {
  const res = await fetch(url, { cache: 'no-store' })
  const json = (await res.json()) as GraphPage<T>
  if (json.error) throwGraphError(json.error)
  return json
}

// Trae todas las páginas de un endpoint de lista (sigue paging.next).
async function graphFetchAll<T>(
  creds: MetaCredentials,
  path: string,
  params: Record<string, string> = {}
): Promise<T[]> {
  assertCredentials(creds)
  const url = new URL(`${GRAPH_API_BASE}${path}`)
  url.searchParams.set('access_token', creds.token)
  for (const [key, value] of Object.entries(params)) url.searchParams.set(key, value)

  const out: T[] = []
  let next: string | undefined = url.toString()
  for (let page = 0; next && page < MAX_PAGES; page++) {
    const json: GraphPage<T> = await fetchPage<T>(next)
    if (json.data) out.push(...json.data)
    next = json.paging?.next
  }
  return out
}

export async function validateMetaToken(token: string | undefined): Promise<{
  status: 'connected' | 'expired' | 'invalid' | 'missing'
  message: string
}> {
  if (!token) {
    return { status: 'missing', message: 'No hay token de Meta. Conecta tu cuenta en Configuración.' }
  }
  try {
    const url = new URL(`${GRAPH_API_BASE}/debug_token`)
    url.searchParams.set('input_token', token)
    url.searchParams.set('access_token', token)
    const res = await fetch(url.toString(), { cache: 'no-store' })
    const json = await res.json()
    if (json.error) {
      if (json.error.code === 190) return { status: 'expired', message: 'Token expirado o sesión inválida' }
      return { status: 'invalid', message: json.error.message }
    }
    const data = json.data
    if (!data?.is_valid) return { status: 'expired', message: 'Token inválido o expirado' }
    return {
      status: 'connected',
      message: `Token válido. Expira: ${data.expires_at ? new Date(data.expires_at * 1000).toLocaleDateString() : 'nunca'}`,
    }
  } catch {
    return { status: 'invalid', message: 'No se pudo validar el token' }
  }
}

export interface MetaAccountInfo {
  name: string | null
  currency: string | null
  timezone: string | null
}

/**
 * Nombre, moneda y zona horaria de la cuenta publicitaria. La moneda importa:
 * todos los montos de insights (gasto, valor de compras) vienen en ella.
 * Nunca lanza: si falla, devuelve nulls y el sync sigue.
 */
export async function getAccountInfo(creds: MetaCredentials): Promise<MetaAccountInfo> {
  try {
    assertCredentials(creds)
    const url = new URL(`${GRAPH_API_BASE}/${creds.accountId}`)
    url.searchParams.set('access_token', creds.token)
    url.searchParams.set('fields', 'name,currency,timezone_name')
    const res = await fetch(url.toString(), { cache: 'no-store' })
    const json = await res.json()
    if (json.error) return { name: null, currency: null, timezone: null }
    return {
      name: typeof json.name === 'string' ? json.name : null,
      currency: typeof json.currency === 'string' ? json.currency : null,
      timezone: typeof json.timezone_name === 'string' ? json.timezone_name : null,
    }
  } catch {
    return { name: null, currency: null, timezone: null }
  }
}

export async function getCampaigns(creds: MetaCredentials): Promise<MetaCampaign[]> {
  const fields = 'id,name,status,objective,daily_budget,lifetime_budget,effective_status,created_time,updated_time'
  return graphFetchAll<MetaCampaign>(creds, `/${creds.accountId}/campaigns`, { fields, limit: '100' })
}

const INSIGHT_FIELDS = [
  'campaign_id',
  'campaign_name',
  'impressions',
  'clicks',
  'spend',
  'reach',
  'frequency',
  'cpc',
  'cpm',
  'ctr',
  'actions',
  'action_values',
  'cost_per_action_type',
].join(',')

/**
 * Insights DIARIOS por campaña de toda la cuenta: una fila por campaña y por día
 * (time_increment=1). Cada fila trae date_start = date_stop = ese día.
 * Los días sin entrega no devuelven fila.
 */
export async function getAccountInsightsDaily(
  creds: MetaCredentials,
  datePreset: DatePreset = 'last_14d'
): Promise<MetaInsight[]> {
  return graphFetchAll<MetaInsight>(creds, `/${creds.accountId}/insights`, {
    fields: INSIGHT_FIELDS,
    level: 'campaign',
    date_preset: datePreset,
    time_increment: '1',
    limit: '500',
  })
}
