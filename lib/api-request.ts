import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { verifyAccessToken } from './tokens'

export const unauthorized = () =>
  NextResponse.json(
    { error: 'UNAUTHORIZED', message: 'A valid access token is required.' },
    { status: 401 }
  )

// Returns the authenticated user's ID, or the error response to send.
export function authenticate(request: NextRequest): string | NextResponse {
  if (request.headers.get('x-sync-version') !== '1') {
    return NextResponse.json(
      { error: 'UNSUPPORTED_VERSION', message: 'Missing or unsupported X-Sync-Version header.' },
      { status: 400 }
    )
  }

  const authorization = request.headers.get('authorization')
  const claims = authorization?.startsWith('Bearer ')
    ? verifyAccessToken(authorization.slice(7))
    : null
  return claims ? claims.sub : unauthorized()
}

// Returns the validated input, or the error response to send.
export function validate<T extends z.ZodType>(
  schema: T,
  input: unknown
): { data: z.output<T> } | { response: NextResponse } {
  const parsed = schema.safeParse(input)
  if (parsed.success) return { data: parsed.data }

  const fields: Record<string, string> = {}
  for (const issue of parsed.error.issues) {
    if (issue.path.length > 0) fields[String(issue.path[0])] ??= issue.message
  }
  return { response: NextResponse.json({ error: 'VALIDATION_ERROR', fields }, { status: 400 }) }
}

// Resolves to undefined for invalid JSON, which every object schema rejects.
export function readJson(request: NextRequest): Promise<unknown> {
  return request.json().catch(() => undefined)
}
