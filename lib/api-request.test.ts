import { NextRequest, NextResponse } from 'next/server'
import { authenticate } from './api-request'
import { signAccessToken } from './tokens'

jest.mock('./prisma', () => ({ prisma: {} }))

beforeAll(() => {
  process.env.JWT_SECRET = 'test-secret'
})

const call = (headers: Record<string, string>) =>
  authenticate(new NextRequest('http://localhost/api/contacts', { headers }))

async function expectError(result: string | NextResponse, status: number, error: string) {
  const response = result as NextResponse
  expect(response.status).toBe(status)
  expect(await response.json()).toEqual({ error, message: expect.any(String) })
}

describe('authenticate', () => {
  it('valid token — returns the user ID', () => {
    const token = signAccessToken({ sub: 'user-1', email: 'a@example.com' })
    expect(call({ 'X-Sync-Version': '1', Authorization: `Bearer ${token}` })).toBe('user-1')
  })

  it.each<Record<string, string>>([{}, { 'X-Sync-Version': '2' }])('version header %j — returns 400', async (headers) => {
    await expectError(call(headers), 400, 'UNSUPPORTED_VERSION')
  })

  it.each<Record<string, string>>([{}, { Authorization: 'Bearer nope' }, { Authorization: 'Basic abc' }])(
    'authorization %j — returns 401',
    async (headers) => {
      await expectError(call({ 'X-Sync-Version': '1', ...headers }), 401, 'UNAUTHORIZED')
    }
  )
})
