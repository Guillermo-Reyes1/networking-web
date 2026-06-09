import 'next-auth'
import 'next-auth/jwt'

declare module 'next-auth' {
  interface Session {
    accessToken: string
    error?: 'RefreshTokenExpired'
    user: { id: string; email: string }
  }
  interface User {
    id: string
    email: string
    accessToken: string
    refreshToken: string
    accessTokenExpiry: number
  }
}

declare module 'next-auth/jwt' {
  interface JWT {
    accessToken: string
    refreshToken: string
    accessTokenExpiry: number
    error?: 'RefreshTokenExpired'
  }
}
