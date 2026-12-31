'use server'

import { getSessionToken } from '@/lib/session'
import { invalidateRefreshToken } from '@/lib/tokens'

export async function logoutAction(): Promise<void> {
  const token = await getSessionToken()
  if (token?.refreshToken) {
    await invalidateRefreshToken(token.refreshToken)
  }
}
