'use server'

import { headers } from 'next/headers'
import { getToken } from 'next-auth/jwt'
import { invalidateRefreshToken } from '@/lib/tokens'

export async function logoutAction(): Promise<void> {
  const token = await getToken({
    req: { headers: Object.fromEntries((await headers()).entries()) } as Parameters<typeof getToken>[0]['req'],
    secret: process.env.NEXTAUTH_SECRET!,
  })
  if (token?.refreshToken) {
    await invalidateRefreshToken(token.refreshToken)
  }
}
