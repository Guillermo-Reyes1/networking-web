import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { rotateRefreshToken } from '@/lib/tokens'

const schema = z.object({
  refresh_token: z.string().min(1),
})

export async function POST(request: NextRequest) {
  if (request.headers.get('x-sync-version') !== '1') {
    return NextResponse.json({ error: 'UNSUPPORTED_VERSION' }, { status: 400 })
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

  const result = await rotateRefreshToken(parsed.data.refresh_token)
  if (!result) {
    return NextResponse.json({ error: 'INVALID_REFRESH_TOKEN' }, { status: 401 })
  }

  return NextResponse.json({
    access_token: result.accessToken,
    token_type: 'Bearer',
    expires_in: 3600,
    refresh_token: result.refreshToken,
  })
}
