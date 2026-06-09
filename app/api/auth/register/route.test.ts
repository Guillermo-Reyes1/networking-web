import { NextRequest } from 'next/server'
import { POST } from './route'

jest.mock('@/lib/prisma', () => ({
  prisma: {
    user: {
      findUnique: jest.fn(),
      create: jest.fn(),
    },
  },
}))

jest.mock('@/lib/tokens', () => ({
  hashPassword: jest.fn().mockResolvedValue('hashed'),
  issueTokenPair: jest.fn().mockResolvedValue({
    accessToken: 'access.token.here',
    refreshToken: 'refreshtoken',
    accessTokenExpiry: Date.now() + 3600 * 1000,
  }),
}))

import { prisma } from '@/lib/prisma'
import { hashPassword, issueTokenPair } from '@/lib/tokens'

const mockFindUnique = prisma.user.findUnique as jest.Mock
const mockCreate = prisma.user.create as jest.Mock
const mockHash = hashPassword as jest.Mock
const mockIssue = issueTokenPair as jest.Mock

function makeRequest(body: unknown, headers: Record<string, string> = {}) {
  return new NextRequest('http://localhost/api/auth/register', {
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
  mockFindUnique.mockResolvedValue(null)
  mockCreate.mockResolvedValue({ id: 'user-1', email: 'test@example.com' })
  mockHash.mockResolvedValue('hashed')
  mockIssue.mockResolvedValue({
    accessToken: 'access.token.here',
    refreshToken: 'refreshtoken',
    accessTokenExpiry: Date.now() + 3600 * 1000,
  })
})

describe('POST /api/auth/register', () => {
  it('happy path — returns 201 with token payload', async () => {
    const res = await POST(makeRequest({ email: 'new@example.com', password: 'password123' }))
    expect(res.status).toBe(201)
    const body = await res.json()
    expect(body).toMatchObject({
      access_token: 'access.token.here',
      token_type: 'Bearer',
      expires_in: 3600,
      refresh_token: 'refreshtoken',
    })
  })

  it('duplicate email — returns 409 EMAIL_ALREADY_EXISTS', async () => {
    mockFindUnique.mockResolvedValue({ id: 'existing', email: 'dupe@example.com' })
    const res = await POST(makeRequest({ email: 'dupe@example.com', password: 'password123' }))
    expect(res.status).toBe(409)
    const body = await res.json()
    expect(body.error).toBe('EMAIL_ALREADY_EXISTS')
  })

  it('password < 8 chars — returns 400 VALIDATION_ERROR with password field', async () => {
    const res = await POST(makeRequest({ email: 'new@example.com', password: 'short' }))
    expect(res.status).toBe(400)
    const body = await res.json()
    expect(body.error).toBe('VALIDATION_ERROR')
    expect(body.fields).toHaveProperty('password')
  })

  it('invalid email format — returns 400 VALIDATION_ERROR with email field', async () => {
    const res = await POST(makeRequest({ email: 'not-an-email', password: 'password123' }))
    expect(res.status).toBe(400)
    const body = await res.json()
    expect(body.error).toBe('VALIDATION_ERROR')
    expect(body.fields).toHaveProperty('email')
  })

  it('missing X-Sync-Version — returns 400 UNSUPPORTED_VERSION', async () => {
    const res = await POST(
      makeRequest({ email: 'new@example.com', password: 'password123' }, { 'X-Sync-Version': '' })
    )
    expect(res.status).toBe(400)
    const body = await res.json()
    expect(body.error).toBe('UNSUPPORTED_VERSION')
  })
})
