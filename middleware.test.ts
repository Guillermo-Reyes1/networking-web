import { NextRequest } from 'next/server'
import { middleware } from './middleware'

jest.mock('next-auth/jwt', () => ({ getToken: jest.fn() }))

import { getToken } from 'next-auth/jwt'

const mockGetToken = getToken as jest.Mock
const mockFetch = jest.fn()
const originalFetch = global.fetch
const NEW_COOKIE = 'next-auth.session-token=new; Path=/; HttpOnly; SameSite=Lax'

const run = () =>
  middleware(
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

describe('middleware', () => {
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
    expect(res.headers.get('x-middleware-request-cookie')).toBe('next-auth.session-token=new')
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
