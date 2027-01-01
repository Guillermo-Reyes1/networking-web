import { Prisma } from '@prisma/client'
import { NextRequest } from 'next/server'
import { signAccessToken } from '@/lib/tokens'
import { GET, POST } from './route'

jest.mock('@/lib/prisma', () => ({
  prisma: { contact: { count: jest.fn(), findMany: jest.fn(), create: jest.fn() } },
}))

import { prisma } from '@/lib/prisma'

const db = prisma.contact as unknown as Record<'count' | 'findMany' | 'create', jest.Mock>
const row = {
  id: 'c1', userId: 'user-1', name: 'Jane', company: null, role: null, whereMet: null,
  dateMet: null, followUpDate: null, notes: null, priority: null,
  createdAt: new Date(0), updatedAt: new Date(0),
}

function makeRequest(query = '', init: { method?: string; body?: string; anonymous?: boolean } = {}) {
  const headers: Record<string, string> = { 'X-Sync-Version': '1' }
  if (!init.anonymous) {
    headers.Authorization = `Bearer ${signAccessToken({ sub: 'user-1', email: 'a@example.com' })}`
  }
  return new NextRequest(`http://localhost/api/contacts${query}`, {
    method: init.method,
    body: init.body,
    headers,
  })
}
const post = (body: unknown) =>
  POST(makeRequest('', { method: 'POST', body: typeof body === 'string' ? body : JSON.stringify(body) }))

beforeEach(() => {
  jest.resetAllMocks()
  process.env.JWT_SECRET = 'test-secret'
})

describe('GET /api/contacts', () => {
  it('uses the defaults and returns only the user’s contacts, newest first', async () => {
    db.count.mockResolvedValue(1)
    db.findMany.mockResolvedValue([row])
    const res = await GET(makeRequest())
    expect(res.status).toBe(200)
    const body = await res.json()
    expect(body.data).toHaveLength(1)
    expect(body.pagination).toEqual({ page: 1, page_size: 20, total: 1, total_pages: 1 })
    expect(db.count).toHaveBeenCalledWith({ where: { userId: 'user-1' } })
    expect(db.findMany).toHaveBeenCalledWith({
      where: { userId: 'user-1' },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      skip: 0,
      take: 20,
    })
  })

  it('applies page and page_size', async () => {
    db.count.mockResolvedValue(47)
    db.findMany.mockResolvedValue([row])
    const body = await (await GET(makeRequest('?page=3&page_size=10'))).json()
    expect(body.pagination).toEqual({ page: 3, page_size: 10, total: 47, total_pages: 5 })
    expect(db.findMany).toHaveBeenCalledWith(expect.objectContaining({ skip: 20, take: 10 }))
  })

  it.each([
    [0, '', { page: 1, page_size: 20, total: 0, total_pages: 0 }],
    [5, '?page=9', { page: 9, page_size: 20, total: 5, total_pages: 1 }],
  ])('total %i, query "%s" — returns an empty list', async (total, query, pagination) => {
    db.count.mockResolvedValue(total)
    expect(await (await GET(makeRequest(query))).json()).toEqual({ data: [], pagination })
  })

  it.each(['page=0', 'page=-1', 'page=1.5', 'page=x', 'page=', 'page_size=0', 'page_size=101'])(
    '%s — returns 400',
    async (query) => {
      const res = await GET(makeRequest(`?${query}`))
      expect(res.status).toBe(400)
      expect(Object.keys((await res.json()).fields)).toEqual([query.split('=')[0]])
    }
  )

  it('no token — returns 401', async () => {
    expect((await GET(makeRequest('', { anonymous: true }))).status).toBe(401)
  })
})

describe('POST /api/contacts', () => {
  it('creates the contact for the token’s user, ignoring other owners', async () => {
    db.create.mockResolvedValue(row)
    const res = await post({ name: ' Jane ', date_met: '2026-02-14', userId: 'x', user_id: 'x' })
    expect(res.status).toBe(201)
    expect((await res.json()).id).toBe('c1')
    const { data } = db.create.mock.calls[0][0]
    expect(data).toMatchObject({ name: 'Jane', userId: 'user-1', dateMet: new Date('2026-02-14') })
    expect(data).not.toHaveProperty('user_id')
  })

  it('user no longer exists — returns 401', async () => {
    db.create.mockRejectedValue(
      new Prisma.PrismaClientKnownRequestError('no user', { code: 'P2003', clientVersion: '5' })
    )
    expect((await post({ name: 'Jane' })).status).toBe(401)
  })

  it('invalid fields — returns 400 with only those fields', async () => {
    const res = await post({ name: '', priority: 'urgent', company: 'Acme' })
    expect(res.status).toBe(400)
    expect(await res.json()).toEqual({
      error: 'VALIDATION_ERROR',
      fields: { name: 'Name is required.', priority: 'Must be one of: hot, warm, cold.' },
    })
    expect(db.create).not.toHaveBeenCalled()
  })

  it.each(['{', '[]', 'null'])('body %s — returns 400', async (body) => {
    const res = await post(body)
    expect(res.status).toBe(400)
    expect((await res.json()).error).toBe('VALIDATION_ERROR')
  })

  it('no token — returns 401', async () => {
    const res = await POST(makeRequest('', { method: 'POST', body: '{}', anonymous: true }))
    expect(res.status).toBe(401)
  })
})
