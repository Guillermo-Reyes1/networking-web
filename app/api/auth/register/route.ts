import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { prisma } from '@/lib/prisma'
import { hashPassword, issueTokenPair } from '@/lib/tokens'

const schema = z.object({
  email: z.string().email('Invalid email format.'),
  password: z.string().min(8, 'Password must be at least 8 characters.'),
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
    const fields: Record<string, string> = {}
    for (const issue of parsed.error.issues) {
      const key = String(issue.path[0])
      fields[key] = issue.message
    }
    return NextResponse.json({ error: 'VALIDATION_ERROR', fields }, { status: 400 })
  }

  const email = parsed.data.email.toLowerCase()

  const existing = await prisma.user.findUnique({ where: { email } })
  if (existing) {
    return NextResponse.json(
      { error: 'EMAIL_ALREADY_EXISTS', message: 'An account with this email address already exists.' },
      { status: 409 }
    )
  }

  const passwordHash = await hashPassword(parsed.data.password)
  const user = await prisma.user.create({ data: { email, passwordHash } })
  const tokens = await issueTokenPair(user.id, user.email)

  return NextResponse.json(
    {
      access_token: tokens.accessToken,
      token_type: 'Bearer',
      expires_in: 3600,
      refresh_token: tokens.refreshToken,
    },
    { status: 201 }
  )
}
