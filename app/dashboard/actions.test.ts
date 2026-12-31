import { encode } from 'next-auth/jwt'
import { logoutAction } from './actions'

const mockCookies = jest.fn()
jest.mock('next/headers', () => ({
  cookies: async () => ({ getAll: mockCookies }),
  headers: async () => new Headers(),
}))
jest.mock('@/lib/tokens', () => ({ invalidateRefreshToken: jest.fn() }))

import { invalidateRefreshToken } from '@/lib/tokens'

const SECRET = 'test-secret'
const originalSecret = process.env.NEXTAUTH_SECRET

beforeEach(() => {
  jest.clearAllMocks()
  process.env.NEXTAUTH_SECRET = SECRET
})
afterAll(() => {
  if (originalSecret === undefined) delete process.env.NEXTAUTH_SECRET
  else process.env.NEXTAUTH_SECRET = originalSecret
})

describe('logoutAction', () => {
  it('revokes the refresh token held in the session cookie', async () => {
    const value = await encode({
      secret: SECRET,
      token: { accessToken: 'a', refreshToken: 'refresh-1', accessTokenExpiry: 0 },
    })
    mockCookies.mockReturnValue([{ name: 'next-auth.session-token', value }])
    await logoutAction()
    expect(invalidateRefreshToken).toHaveBeenCalledWith('refresh-1')
  })

  it('does nothing without a session', async () => {
    mockCookies.mockReturnValue([])
    await logoutAction()
    expect(invalidateRefreshToken).not.toHaveBeenCalled()
  })
})
