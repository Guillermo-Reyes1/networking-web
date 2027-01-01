import { NextRequest } from 'next/server'
import { config, proxy } from './proxy'

jest.mock('next-auth/jwt', () => ({ getToken: jest.fn() }))

import { getToken } from 'next-auth/jwt'

const mockGetToken = getToken as jest.Mock
const mockFetch = jest.fn()
const originalFetch = global.fetch
const NEW_COOKIE = 'next-auth.session-token=new; Path=/; HttpOnly; SameSite=Lax'

const run = () =>
  proxy(
    new NextRequest('http://localhost/dashboard', {
      headers: { cookie: 'next-auth.session-token=old' },
    })
  )

const sessionResponse = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'set-cookie': NEW_COOKIE } })

beforeEach(() => {
  jest.resetAllMocks()
  global.fetch = mockFetch
})
afterAll(() => {
  global.fetch = originalFetch
})

describe('proxy', () => {
  it('no session — redirects to login', async () => {
    mockGetToken.mockResolvedValue(null)
    const res = await run()
    expect(res.headers.get('location')).toBe('http://localhost/login?callbackUrl=%2Fdashboard')
  })

  it('unexpired access token — continues without refreshing', async () => {
    mockGetToken.mockResolvedValue({ accessTokenExpiry: Date.now() + 60_000 })
    const res = await run()
    expect(res.headers.get('location')).toBeNull()
    expect(mockFetch).not.toHaveBeenCalled()
  })

  it('expired access token — gives the new cookie to the browser and the page', async () => {
    mockGetToken.mockResolvedValue({ accessTokenExpiry: Date.now() - 1 })
    mockFetch.mockResolvedValue(sessionResponse({ user: { id: '1' } }))
    const res = await run()
    expect(res.headers.get('location')).toBeNull()
    expect(res.headers.getSetCookie()).toContain(NEW_COOKIE)
    expect(res.headers.get('cache-control')).toBe('private, no-store')
    expect(res.headers.get('x-middleware-request-cookie')).toBe('next-auth.session-token=new')
  })

  it('sends the current session cookie to the session endpoint', async () => {
    mockGetToken.mockResolvedValue({ accessTokenExpiry: Date.now() - 1 })
    mockFetch.mockResolvedValue(sessionResponse({ user: { id: '1' } }))
    await run()
    const [url, init] = mockFetch.mock.calls[0]
    expect(new URL(url).pathname).toBe('/api/auth/session')
    expect(init.headers.cookie).toBe('next-auth.session-token=old')
  })

  it('forwards every cookie of a chunked session, decoded for the page', async () => {
    const chunks = ['next-auth.session-token.0=a%2Bb; Path=/', 'next-auth.session-token.1=c; Path=/']
    const session = new Response(JSON.stringify({ user: { id: '1' } }))
    for (const chunk of chunks) session.headers.append('set-cookie', chunk)
    mockGetToken.mockResolvedValue({ accessTokenExpiry: Date.now() - 1 })
    mockFetch.mockResolvedValue(session)
    const res = await run()
    expect(res.headers.getSetCookie()).toEqual(expect.arrayContaining(chunks))
    const forwarded = new NextRequest('http://localhost/', {
      headers: { cookie: res.headers.get('x-middleware-request-cookie')! },
    })
    expect(forwarded.cookies.get('next-auth.session-token.0')?.value).toBe('a+b')
    expect(forwarded.cookies.get('next-auth.session-token.1')?.value).toBe('c')
  })

  it('covers the dashboard and everything below it', () => {
    expect(config.matcher).toContain('/dashboard/:path*')
  })

  it.each([
    ['refresh token rejected', () => Promise.resolve(sessionResponse({ user: { id: '1' }, error: 'RefreshTokenExpired' }))],
    ['session endpoint failure', () => Promise.resolve(sessionResponse({}, 500))],
    ['network failure', () => Promise.reject(new Error('down'))],
  ])('%s — redirects to login and keeps the existing cookie', async (_name, respond) => {
    mockGetToken.mockResolvedValue({ accessTokenExpiry: Date.now() - 1 })
    mockFetch.mockImplementation(respond)
    const res = await run()
    expect(res.headers.get('location')).toContain('/login')
    expect(res.headers.getSetCookie()).toEqual([])
  })
})
