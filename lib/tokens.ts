import bcrypt from 'bcryptjs'
import jwt from 'jsonwebtoken'
import crypto from 'crypto'
import { prisma } from './prisma'

export async function hashPassword(plain: string): Promise<string> {
  return bcrypt.hash(plain, 12)
}

export async function verifyPassword(plain: string, hash: string): Promise<boolean> {
  return bcrypt.compare(plain, hash)
}

export function signAccessToken(payload: { sub: string; email: string }): string {
  return jwt.sign(payload, process.env.JWT_SECRET!, {
    algorithm: 'HS256',
    expiresIn: 3600,
  })
}

export function verifyAccessToken(
  token: string
): { sub: string; email: string; iat: number; exp: number } | null {
  try {
    return jwt.verify(token, process.env.JWT_SECRET!, {
      algorithms: ['HS256'],
    }) as { sub: string; email: string; iat: number; exp: number }
  } catch {
    return null
  }
}

export function generateRefreshToken(): string {
  return crypto.randomBytes(32).toString('hex')
}

export async function validateCredentials(
  email: string,
  password: string
): Promise<{ id: string; email: string } | null> {
  const normalized = email.toLowerCase()
  const user = await prisma.user.findUnique({ where: { email: normalized } })
  if (!user) return null
  const valid = await verifyPassword(password, user.passwordHash)
  if (!valid) return null
  return { id: user.id, email: user.email }
}

export async function issueTokenPair(
  userId: string,
  email: string
): Promise<{ accessToken: string; refreshToken: string; accessTokenExpiry: number }> {
  const refreshToken = generateRefreshToken()
  await prisma.refreshToken.create({
    data: {
      userId,
      token: refreshToken,
      expiresAt: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
    },
  })
  const accessToken = signAccessToken({ sub: userId, email })
  return { accessToken, refreshToken, accessTokenExpiry: Date.now() + 3600 * 1000 }
}

export async function rotateRefreshToken(
  oldToken: string
): Promise<{ accessToken: string; refreshToken: string; accessTokenExpiry: number } | null> {
  const existing = await prisma.refreshToken.findUnique({
    where: { token: oldToken },
    include: { user: true },
  })
  if (!existing) return null
  if (existing.invalidatedAt !== null) return null
  if (existing.expiresAt < new Date()) return null

  const newToken = generateRefreshToken()
  await prisma.$transaction([
    prisma.refreshToken.update({
      where: { id: existing.id },
      data: { invalidatedAt: new Date() },
    }),
    prisma.refreshToken.create({
      data: {
        userId: existing.userId,
        token: newToken,
        expiresAt: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
      },
    }),
  ])

  const accessToken = signAccessToken({ sub: existing.userId, email: existing.user.email })
  return { accessToken, refreshToken: newToken, accessTokenExpiry: Date.now() + 3600 * 1000 }
}

export async function isRefreshTokenActive(token: string): Promise<boolean> {
  const row = await prisma.refreshToken.findUnique({ where: { token } })
  return row !== null && row.invalidatedAt === null && row.expiresAt > new Date()
}

export async function invalidateRefreshToken(token: string): Promise<void> {
  await prisma.refreshToken.updateMany({
    where: { token, invalidatedAt: null },
    data: { invalidatedAt: new Date() },
  })
}
