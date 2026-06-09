import { NextRequest } from 'next/server'
import { POST } from './route'

jest.mock('@/lib/tokens', () => ({
  rotateRefreshToken: jest.fn(),
}))

import { rotateRefreshToken } from '@/lib/tokens'

const mockRotate = rotateRefreshToken as jest.Mock

const newTokenPair = {
  accessToken: 'new.access.token',
  refreshToken: 'newrefreshtoken',
  accessTokenExpiry: Date.now() + 3600 * 1000,
}

function makeRequest(body: unknown, headers: Record<string, string> = {}) {
  return new NextRequest('http://localhost/api/auth/refresh', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Sync-Version': '1',
      ...headers,
    },
    body: JSON.stringify(body),
  })
}

beforeEach(() => {
  jest.clearAllMocks()
})

describe('POST /api/auth/refresh', () => {
  it('happy path — returns 200 with new token pair', async () => {
    mockRotate.mockResolvedValue(newTokenPair)
    const res = await POST(makeRequest({ refresh_token: 'valid-refresh-token' }))
    expect(res.status).toBe(200)
    const body = await res.json()
    expect(body).toMatchObject({
      access_token: 'new.access.token',
      token_type: 'Bearer',
      expires_in: 3600,
      refresh_token: 'newrefreshtoken',
    })
    expect(mockRotate).toHaveBeenCalledWith('valid-refresh-token')
  })

  it('old token is invalid after rotation — second call returns 401', async () => {
    mockRotate
      .mockResolvedValueOnce(newTokenPair)
      .mockResolvedValueOnce(null)
    const first = await POST(makeRequest({ refresh_token: 'old-token' }))
    expect(first.status).toBe(200)
    const second = await POST(makeRequest({ refresh_token: 'old-token' }))
    expect(second.status).toBe(401)
  })

  it('expired refresh token — returns 401 INVALID_REFRESH_TOKEN', async () => {
    mockRotate.mockResolvedValue(null)
    const res = await POST(makeRequest({ refresh_token: 'expired-token' }))
    expect(res.status).toBe(401)
    const body = await res.json()
    expect(body.error).toBe('INVALID_REFRESH_TOKEN')
  })

  it('revoked token — returns 401 INVALID_REFRESH_TOKEN', async () => {
    mockRotate.mockResolvedValue(null)
    const res = await POST(makeRequest({ refresh_token: 'revoked-token' }))
    expect(res.status).toBe(401)
    const body = await res.json()
    expect(body.error).toBe('INVALID_REFRESH_TOKEN')
  })

  it('token not in DB — returns 401 INVALID_REFRESH_TOKEN', async () => {
    mockRotate.mockResolvedValue(null)
    const res = await POST(makeRequest({ refresh_token: 'unknown-token' }))
    expect(res.status).toBe(401)
    const body = await res.json()
    expect(body.error).toBe('INVALID_REFRESH_TOKEN')
  })

  it('missing X-Sync-Version — returns 400 UNSUPPORTED_VERSION', async () => {
    const res = await POST(
      makeRequest({ refresh_token: 'valid-token' }, { 'X-Sync-Version': '' })
    )
    expect(res.status).toBe(400)
    const body = await res.json()
    expect(body.error).toBe('UNSUPPORTED_VERSION')
  })
})
