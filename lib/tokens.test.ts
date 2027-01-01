import { isRefreshTokenActive } from './tokens'

jest.mock('./prisma', () => ({ prisma: { refreshToken: { findUnique: jest.fn() } } }))

import { prisma } from './prisma'

const future = new Date(Date.now() + 60_000)

it.each([
  ['live', { invalidatedAt: null, expiresAt: future }, true],
  ['revoked', { invalidatedAt: new Date(), expiresAt: future }, false],
  ['expired', { invalidatedAt: null, expiresAt: new Date(0) }, false],
  ['unknown', null, false],
])('isRefreshTokenActive — %s token', async (_name, row, expected) => {
  ;(prisma.refreshToken.findUnique as jest.Mock).mockResolvedValue(row)
  expect(await isRefreshTokenActive('token')).toBe(expected)
})
