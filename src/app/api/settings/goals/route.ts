import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { getAuthUser, getMetaConnection } from '@/lib/auth'
import { createClient } from '@/lib/db/supabase/server'
import { getAccountGoals } from '@/lib/scoring/user-config'
import { getAccountCurrency } from '@/lib/account-currency'
import { DEFAULT_CURRENCY } from '@/lib/currency'

// Cada meta es opcional: quien solo conoce su costo máximo por conversión no
// tiene por qué inventar un ROAS. null = sin meta (el motor no asume un valor).
const GoalsSchema = z
  .object({
    target_cpa: z.number().positive().max(1_000_000).nullable(),
    target_roas: z.number().positive().max(1000).nullable(),
    monthly_budget: z.number().nonnegative().max(100_000_000).nullable(),
  })
  .refine(g => g.target_cpa != null || g.target_roas != null, {
    message: 'Define al menos una meta',
  })

// GET — metas de la cuenta ACTIVA (null si no se han definido)
export async function GET() {
  const auth = await getAuthUser()
  if ('error' in auth) return auth.error

  const connection = await getMetaConnection(auth.user.id)
  if (!connection) {
    return NextResponse.json({
      account_id: null,
      account_name: null,
      currency: DEFAULT_CURRENCY,
      target_cpa: null,
      target_roas: null,
      monthly_budget: null,
      is_default: true,
    })
  }

  const supabase = await createClient()
  const goals = await getAccountGoals(supabase, auth.user.id, connection.ad_account_id)

  return NextResponse.json({
    account_id: connection.ad_account_id,
    account_name: connection.account_name || connection.ad_account_id,
    currency: await getAccountCurrency(supabase, connection.ad_account_id),
    ...goals,
    is_default: goals.target_cpa == null && goals.target_roas == null,
  })
}

// PATCH — guardar las metas de la cuenta ACTIVA
export async function PATCH(req: NextRequest) {
  const auth = await getAuthUser()
  if ('error' in auth) return auth.error

  let body: unknown
  try {
    body = await req.json()
  } catch {
    return NextResponse.json({ ok: false, message: 'Body inválido' }, { status: 400 })
  }

  const parsed = GoalsSchema.safeParse(body)
  if (!parsed.success) {
    return NextResponse.json(
      { ok: false, message: 'Define al menos una meta (costo máximo por conversión o ROAS mínimo), con valores mayores a 0.' },
      { status: 400 }
    )
  }

  const connection = await getMetaConnection(auth.user.id)
  if (!connection) {
    return NextResponse.json({ ok: false, message: 'Conecta una cuenta de Meta antes de definir metas.' }, { status: 400 })
  }

  const supabase = await createClient()
  const { error } = await supabase.from('account_goals').upsert(
    {
      user_id: auth.user.id,
      ad_account_id: connection.ad_account_id,
      target_cpa: parsed.data.target_cpa,
      target_roas: parsed.data.target_roas,
      monthly_budget: parsed.data.monthly_budget || null,
      updated_at: new Date().toISOString(),
    },
    { onConflict: 'user_id,ad_account_id' }
  )

  if (error) {
    console.error('[Goals] DB error:', error)
    return NextResponse.json({ ok: false, message: 'Error al guardar las metas' }, { status: 500 })
  }

  return NextResponse.json({
    ok: true,
    message: `Metas guardadas para ${connection.account_name || connection.ad_account_id}. Sincroniza para que AdPilot recalcule.`,
  })
}
