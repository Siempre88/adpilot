import { NextResponse } from 'next/server'
import { withMetaAuth } from '@/lib/api-auth'
import { validateMetaToken } from '@/lib/meta/client'

export async function GET() {
  const auth = await withMetaAuth()
  if ('error' in auth) return auth.error

  const result = await validateMetaToken(auth.connection.access_token)
  return NextResponse.json(result)
}
