import { getToken } from 'next-auth/jwt'
import { NextResponse } from 'next/server'
import type { NextRequest } from 'next/server'

function redirectToLogin(request: NextRequest) {
  const loginUrl = new URL('/login', request.url)
  loginUrl.searchParams.set('callbackUrl', request.nextUrl.pathname)
  return NextResponse.redirect(loginUrl)
}

// Server components cannot write cookies, so a refresh token rotated during render would be
// lost and the user logged out on the next request. Rotate here instead, through NextAuth's
// session endpoint (which owns the cookie format), and pass the new cookie to both the browser
// and the page being rendered.
async function refreshSession(request: NextRequest) {
  const baseUrl = process.env.NEXTAUTH_URL ?? request.nextUrl.origin
  let setCookies: string[]
  try {
    const res = await fetch(new URL('/api/auth/session', baseUrl), {
      headers: { cookie: request.headers.get('cookie') ?? '' },
      cache: 'no-store',
    })
    const session = res.ok ? await res.json() : null
    if (!session?.user || session.error) return redirectToLogin(request)
    setCookies = res.headers.getSetCookie()
  } catch {
    return redirectToLogin(request)
  }

  for (const cookie of setCookies) {
    const pair = cookie.split(';', 1)[0]
    const separator = pair.indexOf('=')
    request.cookies.set(
      pair.slice(0, separator),
      decodeURIComponent(pair.slice(separator + 1))
    )
  }

  const response = NextResponse.next({ request: { headers: request.headers } })
  for (const cookie of setCookies) response.headers.append('set-cookie', cookie)
  // Static pages are otherwise marked as publicly cacheable, which could share this cookie.
  response.headers.set('cache-control', 'private, no-store')
  return response
}

export async function proxy(request: NextRequest) {
  const token = await getToken({ req: request })

  if (!token || token.error === 'RefreshTokenExpired') return redirectToLogin(request)
  if (Date.now() >= token.accessTokenExpiry) return refreshSession(request)

  return NextResponse.next()
}

export const config = {
  matcher: ['/dashboard/:path*'],
}
