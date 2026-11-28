// AdPilot — Cifrado del token de Meta en reposo. Server-only.
//
// El token de Meta se guarda en meta_connections.access_token. Las reglas RLS
// dejan que cada usuario lea su propia fila, así que sin cifrar el navegador
// podría pedirla directamente a Supabase. Cifrando en el servidor con una
// clave que SOLO existe en el entorno del servidor (nunca NEXT_PUBLIC_*):
//   - la base y sus copias de seguridad no guardan el token en claro, y
//   - lo que un navegador pueda leer de esa columna no sirve sin la clave.
//
// Clave: META_TOKEN_ENCRYPTION_KEY = 32 bytes en base64 (o 64 caracteres hex).
// Generarla:  node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"
//
// Sin la variable, la app sigue funcionando y guarda el token en claro (modo
// compatible). Al definirla, los tokens existentes se cifran solos la próxima
// vez que se leen (ver getMetaConnection).
//
// ⚠️ Si la clave se pierde o se cambia, los tokens cifrados ya no se pueden
// leer: el usuario tendrá que pegar su token otra vez.

import { createCipheriv, createDecipheriv, randomBytes } from 'crypto'

const PREFIX = 'enc:v1:'
const ALGORITHM = 'aes-256-gcm'
const IV_BYTES = 12

function loadKey(): Buffer | null {
  const raw = process.env.META_TOKEN_ENCRYPTION_KEY?.trim()
  if (!raw) return null

  const key = /^[0-9a-fA-F]{64}$/.test(raw) ? Buffer.from(raw, 'hex') : Buffer.from(raw, 'base64')
  if (key.length !== 32) {
    throw new Error('META_TOKEN_ENCRYPTION_KEY debe ser de 32 bytes (base64 o hex).')
  }
  return key
}

export function isTokenEncryptionEnabled(): boolean {
  return loadKey() !== null
}

export function isEncryptedToken(stored: string): boolean {
  return stored.startsWith(PREFIX)
}

/** Devuelve el valor a guardar en la base. Sin clave configurada, devuelve el token tal cual. */
export function encryptToken(plain: string): string {
  const key = loadKey()
  if (!key) return plain

  const iv = randomBytes(IV_BYTES)
  const cipher = createCipheriv(ALGORITHM, key, iv)
  const data = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()])
  const tag = cipher.getAuthTag()

  return PREFIX + [iv, tag, data].map(b => b.toString('base64url')).join('.')
}

export class TokenDecryptError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'TokenDecryptError'
  }
}

/** Devuelve el token en claro. Acepta valores sin cifrar (anteriores a la clave). */
export function decryptToken(stored: string): string {
  if (!isEncryptedToken(stored)) return stored

  const key = loadKey()
  if (!key) {
    throw new TokenDecryptError('El token está cifrado pero falta META_TOKEN_ENCRYPTION_KEY en el servidor.')
  }

  const parts = stored.slice(PREFIX.length).split('.')
  if (parts.length !== 3) throw new TokenDecryptError('Formato de token cifrado inválido.')

  try {
    const [iv, tag, data] = parts.map(p => Buffer.from(p, 'base64url'))
    const decipher = createDecipheriv(ALGORITHM, key, iv)
    decipher.setAuthTag(tag)
    return Buffer.concat([decipher.update(data), decipher.final()]).toString('utf8')
  } catch {
    throw new TokenDecryptError('No se pudo descifrar el token (¿cambió la clave?).')
  }
}
