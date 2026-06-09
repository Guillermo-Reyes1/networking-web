import { NextRequest } from 'next/server'
import { POST } from './route'

jest.mock('@/lib/tokens', () => ({
  verifyAccessToken: jest.fn(),
  invalidateRefreshToken: jest.fn().mockResolvedValue(undefined),
}))

import { verifyAccessToken, invalidateRefreshToken } from '@/lib/tokens'

const mockVerify = verifyAccessToken as jest.Mock
const mockInvalidate = invalidateRefreshToken as jest.Mock

const validClaims = { sub: 'user-1', email: 'test@example.com', iat: 0, exp: 9999999999 }

function makeRequest(
  body: unknown,
  headers: Record<string, string> = {}
) {
  return new NextRequest('http://localhost/api/auth/logout', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Sync-Version': '1',
      Authorization: 'Bearer valid.access.token',
      ...headers,
    },
    body: JSON.stringify(body),
  })
}

beforeEach(() => {
  jest.clearAllMocks()
  mockVerify.mockReturnValue(validClaims)
  mockInvalidate.mockResolvedValue(undefined)
})

describe('POST /api/auth/logout', () => {
  it('happy path — returns 204 and invalidates refresh token', async () => {
    const res = await POST(makeRequest({ refresh_token: 'valid-refresh-token' }))
    expect(res.status).toBe(204)
    expect(mockInvalidate).toHaveBeenCalledWith('valid-refresh-token')
  })

  it('missing Authorization header — returns 401 UNAUTHORIZED', async () => {
    const res = await POST(
      makeRequest({ refresh_token: 'token' }, { Authorization: '' })
    )
    expect(res.status).toBe(401)
    const body = await res.json()
    expect(body.error).toBe('UNAUTHORIZED')
  })

  it('invalid access token — returns 401 UNAUTHORIZED', async () => {
    mockVerify.mockReturnValue(null)
    const res = await POST(makeRequest({ refresh_token: 'token' }))
    expect(res.status).toBe(401)
    const body = await res.json()
    expect(body.error).toBe('UNAUTHORIZED')
  })

  it('expired access token — returns 401 UNAUTHORIZED', async () => {
    mockVerify.mockReturnValue(null)
    const res = await POST(makeRequest({ refresh_token: 'token' }))
    expect(res.status).toBe(401)
    const body = await res.json()
    expect(body.error).toBe('UNAUTHORIZED')
  })

  it('missing X-Sync-Version — returns 400 UNSUPPORTED_VERSION', async () => {
    const res = await POST(
      makeRequest({ refresh_token: 'token' }, { 'X-Sync-Version': '' })
    )
    expect(res.status).toBe(400)
    const body = await res.json()
    expect(body.error).toBe('UNSUPPORTED_VERSION')
  })
})
