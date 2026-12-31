'use server'

import { cookies, headers } from 'next/headers'
import { getToken } from 'next-auth/jwt'
import { invalidateRefreshToken } from '@/lib/tokens'

export async function logoutAction(): Promise<void> {
  // getToken() reads the session from req.cookies; it does not parse the Cookie header.
  const token = await getToken({
    req: { cookies: await cookies(), headers: await headers() } as unknown as Parameters<typeof getToken>[0]['req'],
    secret: process.env.NEXTAUTH_SECRET!,
  })
  if (token?.refreshToken) {
    await invalidateRefreshToken(token.refreshToken)
  }
}
