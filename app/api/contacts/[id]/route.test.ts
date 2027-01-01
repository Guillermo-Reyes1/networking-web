import { Prisma } from '@prisma/client'
import { NextRequest } from 'next/server'
import { signAccessToken } from '@/lib/tokens'
import { DELETE, GET, PATCH } from './route'

jest.mock('@/lib/prisma', () => ({
  prisma: { contact: { findUnique: jest.fn(), update: jest.fn(), deleteMany: jest.fn() } },
}))

import { prisma } from '@/lib/prisma'

const db = prisma.contact as unknown as Record<'findUnique' | 'update' | 'deleteMany', jest.Mock>
const ID = '550e8400-e29b-41d4-a716-446655440000'
const where = { id: ID, userId: 'user-1' }
const row = {
  ...where, name: 'Jane', company: 'Acme', role: null, whereMet: null, dateMet: null,
  followUpDate: null, notes: null, priority: null, createdAt: new Date(0), updatedAt: new Date(0),
}
const handlers = { GET, PATCH, DELETE }

function call(method: keyof typeof handlers, { id = ID, body = {} as unknown, anonymous = false } = {}) {
  const headers: Record<string, string> = { 'X-Sync-Version': '1' }
  if (!anonymous) {
    headers.Authorization = `Bearer ${signAccessToken({ sub: 'user-1', email: 'a@example.com' })}`
  }
  const request = new NextRequest(`http://localhost/api/contacts/${id}`, {
    method,
    headers,
    body: method === 'PATCH' ? JSON.stringify(body) : undefined,
  })
  return handlers[method](request, { params: Promise.resolve({ id }) })
}

beforeEach(() => {
  jest.resetAllMocks()
  process.env.JWT_SECRET = 'test-secret'
})

describe.each(['GET', 'PATCH', 'DELETE'] as const)('%s /api/contacts/:id', (method) => {
  it('no token — returns 401', async () => {
    expect((await call(method, { anonymous: true })).status).toBe(401)
  })

  it('unknown ID or another user’s contact — returns 404', async () => {
    db.findUnique.mockResolvedValue(null)
    db.deleteMany.mockResolvedValue({ count: 0 })
    const res = await call(method, { body: { name: 'New' } })
    expect(res.status).toBe(404)
    expect(await res.json()).toEqual({ error: 'NOT_FOUND', message: 'Contact not found.' })
    expect((method === 'DELETE' ? db.deleteMany : db.findUnique).mock.calls).toEqual([[{ where }]])
    expect(db.update).not.toHaveBeenCalled()
  })

  it('malformed ID — returns 404 without a query', async () => {
    expect((await call(method, { id: 'nope' })).status).toBe(404)
    expect(db.findUnique).not.toHaveBeenCalled()
    expect(db.deleteMany).not.toHaveBeenCalled()
  })
})

it('GET — returns the contact, accepting an uppercase ID', async () => {
  db.findUnique.mockResolvedValue(row)
  const res = await call('GET', { id: ID.toUpperCase() })
  expect(res.status).toBe(200)
  expect(await res.json()).toMatchObject({ id: ID, name: 'Jane' })
  expect(db.findUnique).toHaveBeenCalledWith({ where })
})

it('DELETE — returns 204', async () => {
  db.deleteMany.mockResolvedValue({ count: 1 })
  expect((await call('DELETE')).status).toBe(204)
  expect(db.deleteMany).toHaveBeenCalledWith({ where })
})

describe('PATCH', () => {
  beforeEach(() => db.findUnique.mockResolvedValue(row))

  it('writes only the keys sent, with null clearing a field', async () => {
    db.update.mockResolvedValue({ ...row, priority: 'warm' })
    const res = await call('PATCH', { body: { priority: 'warm', follow_up_date: null } })
    expect(res.status).toBe(200)
    expect(await res.json()).toMatchObject({ priority: 'warm', company: 'Acme' })
    // toEqual ignores undefined, which Prisma treats as "leave unchanged".
    expect(db.update.mock.calls[0][0]).toEqual({ where, data: { priority: 'warm', followUpDate: null } })
  })

  it.each([{}, { unknown: 1 }])('body %j — returns the contact without writing', async (body) => {
    const res = await call('PATCH', { body })
    expect(res.status).toBe(200)
    expect((await res.json()).name).toBe('Jane')
    expect(db.update).not.toHaveBeenCalled()
  })

  it.each([{ name: ' ' }, { name: null }, { priority: 'urgent' }])('body %j — returns 400', async (body) => {
    const res = await call('PATCH', { body })
    expect(res.status).toBe(400)
    expect(Object.keys((await res.json()).fields)).toEqual(Object.keys(body))
  })

  it('contact deleted during the update — returns 404', async () => {
    db.update.mockRejectedValue(
      new Prisma.PrismaClientKnownRequestError('gone', { code: 'P2025', clientVersion: '5' })
    )
    expect((await call('PATCH', { body: { name: 'New' } })).status).toBe(404)
  })

  it('other database errors are not reported as 404', async () => {
    db.update.mockRejectedValue(new Error('down'))
    await expect(call('PATCH', { body: { name: 'New' } })).rejects.toThrow('down')
  })
})
