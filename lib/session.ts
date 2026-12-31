import { cookies, headers } from 'next/headers'
import { getToken } from 'next-auth/jwt'

// Reads the session cookie, including the tokens that must never reach the browser.
// getToken() takes it from req.cookies; it does not parse the Cookie header.
export async function getSessionToken() {
  return getToken({
    req: { cookies: await cookies(), headers: await headers() } as unknown as Parameters<typeof getToken>[0]['req'],
    secret: process.env.NEXTAUTH_SECRET!,
  })
}
