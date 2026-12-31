import type { JWT } from 'next-auth/jwt'
import { authOptions } from './auth'

jest.mock('./tokens', () => ({
  isRefreshTokenActive: jest.fn(),
  issueTokenPair: jest.fn(),
  rotateRefreshToken: jest.fn(),
  validateCredentials: jest.fn(),
}))

import { isRefreshTokenActive, rotateRefreshToken } from './tokens'

const mockActive = isRefreshTokenActive as jest.Mock
const mockRotate = rotateRefreshToken as jest.Mock
const renewed = { accessToken: 'a2', refreshToken: 'r2', accessTokenExpiry: Date.now() + 3_600_000 }

// Each test uses its own refresh token, because rotations are remembered between calls.
const readSession = (refreshToken: string, accessTokenExpiry = 0) =>
  authOptions.callbacks!.jwt!({
    token: { accessToken: 'a1', refreshToken, accessTokenExpiry },
  } as Parameters<NonNullable<NonNullable<typeof authOptions.callbacks>['jwt']>>[0]) as Promise<JWT>

beforeEach(() => {
  jest.useFakeTimers()
  jest.resetAllMocks()
  mockRotate.mockResolvedValue(renewed)
  mockActive.mockResolvedValue(true)
})
afterEach(() => jest.useRealTimers())

describe('jwt callback', () => {
  it('does not rotate while the access token is valid', async () => {
    expect((await readSession('valid', Date.now() + 1000)).refreshToken).toBe('valid')
    expect(mockRotate).not.toHaveBeenCalled()
  })

  it('requests with the same expired session share one rotation', async () => {
    const together = await Promise.all([readSession('shared'), readSession('shared')])
    const later = await readSession('shared')
    for (const token of [...together, later]) expect(token).toMatchObject(renewed)
    expect(mockRotate).toHaveBeenCalledTimes(1)
  })

  it('does not hand out a rotation that was revoked by signing out', async () => {
    await readSession('signed-out')
    mockActive.mockResolvedValue(false)
    expect((await readSession('signed-out')).error).toBe('RefreshTokenExpired')
  })

  it('stops sharing after 30 seconds', async () => {
    await readSession('old')
    jest.advanceTimersByTime(30_000)
    mockRotate.mockResolvedValue(null)
    expect((await readSession('old')).error).toBe('RefreshTokenExpired')
  })

  it('retries after a failed rotation', async () => {
    mockRotate.mockRejectedValueOnce(new Error('database down'))
    await expect(readSession('retry')).rejects.toThrow('database down')
    expect(await readSession('retry')).toMatchObject(renewed)
  })
})
