import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { verifyAccessToken, invalidateRefreshToken } from '@/lib/tokens'

const schema = z.object({
  refresh_token: z.string().min(1),
})

export async function POST(request: NextRequest) {
  if (request.headers.get('x-sync-version') !== '1') {
    return NextResponse.json({ error: 'UNSUPPORTED_VERSION' }, { status: 400 })
  }

  const authHeader = request.headers.get('authorization')
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return NextResponse.json({ error: 'UNAUTHORIZED' }, { status: 401 })
  }

  const bearerToken = authHeader.slice(7)
  const verified = verifyAccessToken(bearerToken)
  if (!verified) {
    return NextResponse.json({ error: 'UNAUTHORIZED' }, { status: 401 })
  }

  let body: unknown
  try {
    body = await request.json()
  } catch {
    return NextResponse.json({ error: 'VALIDATION_ERROR', fields: {} }, { status: 400 })
  }

  const parsed = schema.safeParse(body)
  if (!parsed.success) {
    return NextResponse.json({ error: 'VALIDATION_ERROR', fields: {} }, { status: 400 })
  }

  await invalidateRefreshToken(parsed.data.refresh_token)

  return new NextResponse(null, { status: 204 })
}
