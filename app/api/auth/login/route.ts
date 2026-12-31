import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { issueTokenPair, validateCredentials } from '@/lib/tokens'

const schema = z.object({
  email: z.string('Required.').min(1, 'Required.').email('Invalid email format.'),
  password: z.string('Required.').min(1, 'Required.'),
})

export async function POST(request: NextRequest) {
  if (request.headers.get('x-sync-version') !== '1') {
    return NextResponse.json(
      { error: 'UNSUPPORTED_VERSION', message: 'Missing or unsupported X-Sync-Version header.' },
      { status: 400 }
    )
  }

  let body: unknown
  try {
    body = await request.json()
  } catch {
    return NextResponse.json({ error: 'VALIDATION_ERROR', fields: {} }, { status: 400 })
  }

  const parsed = schema.safeParse(body)
  if (!parsed.success) {
    const fields: Record<string, string> = {}
    for (const issue of parsed.error.issues) {
      if (issue.path.length > 0) fields[String(issue.path[0])] ??= issue.message
    }
    return NextResponse.json({ error: 'VALIDATION_ERROR', fields }, { status: 400 })
  }

  const user = await validateCredentials(parsed.data.email, parsed.data.password)
  if (!user) {
    return NextResponse.json(
      { error: 'INVALID_CREDENTIALS', message: 'Email or password is incorrect.' },
      { status: 401 }
    )
  }

  const tokens = await issueTokenPair(user.id, user.email)
  return NextResponse.json({
    access_token: tokens.accessToken,
    token_type: 'Bearer',
    expires_in: 3600,
    refresh_token: tokens.refreshToken,
  })
}
