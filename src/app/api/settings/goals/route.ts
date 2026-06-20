import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { getAuthUser } from '@/lib/auth'
import { createClient } from '@/lib/db/supabase/server'
import { DEFAULT_CONFIG } from '@/lib/scoring/config'

const GoalsSchema = z.object({
  target_cpa: z.number().positive().max(1_000_000),
  target_roas: z.number().positive().max(1000),
  monthly_budget: z.number().nonnegative().max(100_000_000),
})

// GET — objetivos actuales del usuario (con defaults si no los ha definido)
export async function GET() {
  const auth = await getAuthUser()
  if ('error' in auth) return auth.error

  const supabase = await createClient()
  const { data } = await supabase
    .from('profiles')
    .select('target_cpa, target_roas, monthly_budget')
    .eq('id', auth.user.id)
    .single()

  return NextResponse.json({
    target_cpa: data?.target_cpa ?? DEFAULT_CONFIG.targetCPA,
    target_roas: data?.target_roas ?? DEFAULT_CONFIG.targetROAS,
    monthly_budget: data?.monthly_budget ?? null,
    is_default: data?.target_cpa == null,
  })
}

// PATCH — guardar objetivos personalizados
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
      { ok: false, message: 'Valores inválidos. CPA y ROAS deben ser mayores a 0.' },
      { status: 400 }
    )
  }

  const supabase = await createClient()
  const { error } = await supabase
    .from('profiles')
    .update({
      target_cpa: parsed.data.target_cpa,
      target_roas: parsed.data.target_roas,
      monthly_budget: parsed.data.monthly_budget,
      updated_at: new Date().toISOString(),
    })
    .eq('id', auth.user.id)

  if (error) {
    return NextResponse.json({ ok: false, message: 'Error al guardar objetivos' }, { status: 500 })
  }

  return NextResponse.json({ ok: true, message: 'Objetivos guardados. Re-sincroniza para aplicarlos.' })
}
