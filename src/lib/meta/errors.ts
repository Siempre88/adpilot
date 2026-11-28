// AdPilot — Meta layer: traducir errores de Graph API a algo accionable.
//
// Meta responde en inglés y con jerga ("Error validating access token: The
// session is invalid because the user logged out"). El usuario necesita saber
// dos cosas: qué pasó y qué hacer. Aquí se clasifican los errores conocidos.

export interface GraphError {
  message: string
  code?: number
  error_subcode?: number
  type?: string
}

export type MetaErrorKind = 'token_expired' | 'token_invalid' | 'permission' | 'rate_limit' | 'account' | 'unknown'

export interface ExplainedMetaError {
  kind: MetaErrorKind
  /** Estado a guardar en meta_connections.token_status cuando aplica. */
  tokenStatus: 'expired' | 'invalid' | null
  /** Mensaje en español: qué pasó + qué hacer. */
  message: string
}

const RENEW = 'Genera un token nuevo y pégalo en Configuración.'

export function explainMetaError(error: GraphError): ExplainedMetaError {
  const code = error.code
  const sub = error.error_subcode

  // 190 = token de acceso inválido; 102 = sesión de API inválida
  if (code === 190 || code === 102) {
    switch (sub) {
      case 463:
        return { kind: 'token_expired', tokenStatus: 'expired', message: `Tu token de Meta venció. ${RENEW}` }
      case 467:
        return {
          kind: 'token_expired',
          tokenStatus: 'expired',
          message: `Tu sesión de Facebook se cerró, y con ella dejó de servir el token. ${RENEW}`,
        }
      case 460:
        return {
          kind: 'token_expired',
          tokenStatus: 'expired',
          message: `Cambiaste la contraseña de Facebook, y eso anuló el token. ${RENEW}`,
        }
      case 458:
        return {
          kind: 'token_invalid',
          tokenStatus: 'invalid',
          message: `Le quitaste el acceso a la app de Meta que generó el token. Vuelve a autorizarla y genera un token nuevo.`,
        }
      case 459:
      case 464:
      case 490:
        return {
          kind: 'token_invalid',
          tokenStatus: 'invalid',
          message: 'Facebook pide verificar tu cuenta antes de seguir. Entra a facebook.com, completa la verificación y genera un token nuevo.',
        }
      default:
        return { kind: 'token_invalid', tokenStatus: 'invalid', message: `El token de Meta no es válido o ya no sirve. ${RENEW}` }
    }
  }

  // Permisos
  if (code === 10 || code === 3 || (code !== undefined && code >= 200 && code <= 299)) {
    return {
      kind: 'permission',
      tokenStatus: null,
      message: 'El token no tiene permiso para leer esta cuenta publicitaria. Genera uno con el permiso ads_read desde un usuario que tenga acceso a la cuenta.',
    }
  }

  // Límite de llamadas
  if (code === 4 || code === 17 || code === 32 || code === 613 || code === 80000 || code === 80004) {
    return {
      kind: 'rate_limit',
      tokenStatus: null,
      message: 'Meta limitó temporalmente las consultas a esta cuenta. Espera unos minutos y vuelve a sincronizar.',
    }
  }

  // Objeto inexistente o sin acceso (cuenta mal escrita, cuenta deshabilitada)
  if (code === 100 && (sub === 33 || /does not exist|cannot be loaded/i.test(error.message))) {
    return {
      kind: 'account',
      tokenStatus: null,
      message: 'Meta no encuentra esa cuenta publicitaria o el token no tiene acceso a ella. Revisa el ID (act_ seguido de números).',
    }
  }

  return { kind: 'unknown', tokenStatus: null, message: `Meta respondió con un error: ${error.message}` }
}

export class MetaAuthError extends Error {
  status: 'expired' | 'invalid'
  constructor(message: string, status: 'expired' | 'invalid') {
    super(message)
    this.name = 'MetaAuthError'
    this.status = status
  }
}

// ─── Aviso de vencimiento ───

export const TOKEN_EXPIRY_WARNING_DAYS = 7

/** Días que le quedan al token. null = no vence (o no se sabe). Negativo = ya venció. */
export function daysUntilExpiry(expiresAt: string | null | undefined, now: Date = new Date()): number | null {
  if (!expiresAt) return null
  const ms = new Date(expiresAt).getTime() - now.getTime()
  if (!Number.isFinite(ms)) return null
  return Math.floor(ms / (24 * 60 * 60 * 1000))
}
