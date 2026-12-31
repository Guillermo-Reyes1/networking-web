import { NextRequest } from 'next/server'
import { POST } from './route'

jest.mock('@/lib/tokens', () => ({
  validateCredentials: jest.fn(),
  issueTokenPair: jest.fn(),
}))

import { issueTokenPair, validateCredentials } from '@/lib/tokens'

const mockValidate = validateCredentials as jest.Mock
const mockIssue = issueTokenPair as jest.Mock

function makeRequest(body: unknown, headers: Record<string, string> = {}) {
  return new NextRequest('http://localhost/api/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Sync-Version': '1', ...headers },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  })
}

beforeEach(() => {
  jest.resetAllMocks()
})

describe('POST /api/auth/login', () => {
  it('happy path — returns 200 with token pair', async () => {
    mockValidate.mockResolvedValue({ id: 'user-1', email: 'user@example.com' })
    mockIssue.mockResolvedValue({ accessToken: 'access', refreshToken: 'refresh' })
    const res = await POST(makeRequest({ email: 'user@example.com', password: 'password123' }))
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({
      access_token: 'access',
      token_type: 'Bearer',
      expires_in: 3600,
      refresh_token: 'refresh',
    })
    expect(mockIssue).toHaveBeenCalledWith('user-1', 'user@example.com')
  })

  it('incorrect credentials — returns 401 and issues no tokens', async () => {
    mockValidate.mockResolvedValue(null)
    const res = await POST(makeRequest({ email: 'user@example.com', password: 'wrong' }))
    expect(res.status).toBe(401)
    expect(await res.json()).toEqual({
      error: 'INVALID_CREDENTIALS',
      message: 'Email or password is incorrect.',
    })
    expect(mockIssue).not.toHaveBeenCalled()
  })

  it.each([{}, { email: '', password: '' }])('missing fields %j — returns 400', async (body) => {
    const res = await POST(makeRequest(body))
    expect(res.status).toBe(400)
    expect(await res.json()).toEqual({
      error: 'VALIDATION_ERROR',
      fields: { email: 'Required.', password: 'Required.' },
    })
  })

  it('malformed email — returns 400', async () => {
    const res = await POST(makeRequest({ email: 'nope', password: 'password123' }))
    expect(res.status).toBe(400)
    expect((await res.json()).fields).toEqual({ email: 'Invalid email format.' })
  })

  it('invalid JSON — returns 400', async () => {
    const res = await POST(makeRequest('{'))
    expect(res.status).toBe(400)
    expect((await res.json()).error).toBe('VALIDATION_ERROR')
  })

  it('missing X-Sync-Version — returns 400 UNSUPPORTED_VERSION', async () => {
    const res = await POST(makeRequest({}, { 'X-Sync-Version': '' }))
    expect(res.status).toBe(400)
    expect((await res.json()).error).toBe('UNSUPPORTED_VERSION')
  })
})
