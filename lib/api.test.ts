import { callApi, contactPath } from './api'

jest.mock('./session', () => ({ getSessionToken: jest.fn() }))

import { getSessionToken } from './session'

const mockToken = getSessionToken as jest.Mock
const mockFetch = jest.fn()
const originalFetch = global.fetch
const originalUrl = process.env.NEXTAUTH_URL
const LOGIN = expect.objectContaining({ digest: expect.stringContaining('/login') })

beforeEach(() => {
  jest.resetAllMocks()
  global.fetch = mockFetch
  process.env.NEXTAUTH_URL = 'http://app.test'
  mockToken.mockResolvedValue({ accessToken: 'access-1' })
})
afterAll(() => {
  global.fetch = originalFetch
  if (originalUrl === undefined) delete process.env.NEXTAUTH_URL
  else process.env.NEXTAUTH_URL = originalUrl
})

const respond = (status: number, body?: unknown) =>
  mockFetch.mockResolvedValue(new Response(body === undefined ? null : JSON.stringify(body), { status }))

describe('callApi', () => {
  it('sends the token, version header and body, and returns the data', async () => {
    respond(201, { id: 'c1' })
    expect(await callApi('POST', '/api/contacts', { name: 'Jane' })).toEqual({ status: 'ok', data: { id: 'c1' } })
    const [url, init] = mockFetch.mock.calls[0]
    expect(String(url)).toBe('http://app.test/api/contacts')
    expect(init).toMatchObject({
      method: 'POST',
      headers: { Authorization: 'Bearer access-1', 'X-Sync-Version': '1' },
      body: '{"name":"Jane"}',
      cache: 'no-store',
    })
  })

  it('maps 204, 404 and validation errors', async () => {
    respond(204)
    expect(await callApi('DELETE', '/x')).toEqual({ status: 'ok', data: undefined })
    respond(404, {})
    expect(await callApi('GET', '/x')).toEqual({ status: 'not-found' })
    respond(400, { error: 'VALIDATION_ERROR', fields: { name: 'Bad' } })
    expect(await callApi('POST', '/x', {})).toEqual({ status: 'invalid', fields: { name: 'Bad' } })
  })

  it('no session or 401 — redirects to login', async () => {
    respond(401, {})
    await expect(callApi('GET', '/x')).rejects.toEqual(LOGIN)
    mockFetch.mockClear()
    mockToken.mockResolvedValue(null)
    await expect(callApi('GET', '/x')).rejects.toEqual(LOGIN)
    expect(mockFetch).not.toHaveBeenCalled()
  })

  it.each([
    [500, {}],
    [400, { error: 'UNSUPPORTED_VERSION' }],
  ])('unexpected status %i — throws', async (status, body) => {
    respond(status, body)
    await expect(callApi('GET', '/x')).rejects.toThrow(`status ${status}`)
  })
})

it('contactPath keeps an ID inside its path segment', () => {
  expect(contactPath('../a?b')).toBe('/api/contacts/..%2Fa%3Fb')
})
