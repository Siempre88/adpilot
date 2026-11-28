// AdPilot — Cliente Supabase con service role. SERVER-ONLY.
//
// ⚠️ Este cliente SALTA RLS: ve y modifica los datos de todos los usuarios.
// Úsalo solo en tareas sin sesión (cron). Nunca lo importes desde un componente
// ni desde una ruta que responda con datos de otro usuario. Cada query debe
// filtrar user_id y cuenta de forma explícita.

import { createClient, type SupabaseClient } from '@supabase/supabase-js'

export function isAdminClientConfigured(): boolean {
  return Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY)
}

export function createAdminClient(): SupabaseClient {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!url || !key) {
    throw new Error('Falta SUPABASE_SERVICE_ROLE_KEY en el servidor.')
  }
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } })
}
