import { type NextAuthOptions } from 'next-auth'
import CredentialsProvider from 'next-auth/providers/credentials'
import { z } from 'zod'
import {
  isRefreshTokenActive,
  issueTokenPair,
  rotateRefreshToken,
  validateCredentials,
} from './tokens'

const credentialsSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
})

const ROTATION_SHARE_MS = 30_000
const recentRotations = new Map<string, ReturnType<typeof rotateRefreshToken>>()

// A page and its preloaded links, or several tabs, can all arrive with the same expired session.
// A refresh token works only once, so they share one rotation instead of all but the first being
// sent to login. Held in memory: sharing does not reach across multiple server instances.
async function rotateOnce(refreshToken: string) {
  const recent = recentRotations.get(refreshToken)
  if (recent) {
    const result = await recent
    // The new token may have been revoked since, by signing out.
    return result && (await isRefreshTokenActive(result.refreshToken)) ? result : null
  }

  const rotation = rotateRefreshToken(refreshToken)
  recentRotations.set(refreshToken, rotation)
  const forget = () => recentRotations.delete(refreshToken)
  setTimeout(forget, ROTATION_SHARE_MS).unref()
  rotation.catch(forget)
  return rotation
}

export const authOptions: NextAuthOptions = {
  providers: [
    CredentialsProvider({
      name: 'credentials',
      credentials: {
        email: { label: 'Email', type: 'email' },
        password: { label: 'Password', type: 'password' },
      },
      async authorize(credentials) {
        const parsed = credentialsSchema.safeParse(credentials)
        if (!parsed.success) return null

        const user = await validateCredentials(parsed.data.email, parsed.data.password)
        if (!user) return null

        const tokens = await issueTokenPair(user.id, user.email)
        return {
          id: user.id,
          email: user.email,
          accessToken: tokens.accessToken,
          refreshToken: tokens.refreshToken,
          accessTokenExpiry: tokens.accessTokenExpiry,
        }
      },
    }),
  ],

  session: { strategy: 'jwt' },

  pages: {
    signIn: '/login',
    signOut: '/login',
  },

  callbacks: {
    async jwt({ token, user }) {
      if (user) {
        return {
          ...token,
          accessToken: user.accessToken,
          refreshToken: user.refreshToken,
          accessTokenExpiry: user.accessTokenExpiry,
        }
      }

      if (Date.now() < token.accessTokenExpiry) {
        return token
      }

      const result = await rotateOnce(token.refreshToken)
      if (!result) {
        return { ...token, error: 'RefreshTokenExpired' as const }
      }
      return {
        ...token,
        accessToken: result.accessToken,
        refreshToken: result.refreshToken,
        accessTokenExpiry: result.accessTokenExpiry,
        error: undefined,
      }
    },

    async session({ session, token }) {
      session.user.id = token.sub!
      session.accessToken = token.accessToken
      if (token.error) session.error = token.error
      return session
    },
  },
}

// For getServerSession() in server components. They cannot write cookies, so they must never
// rotate the refresh token; proxy.ts does that before the page renders.
export const serverComponentAuthOptions: NextAuthOptions = {
  ...authOptions,
  callbacks: {
    ...authOptions.callbacks,
    jwt: ({ token }) => token,
  },
}
