# Implementation Plan: Web Platform Overlay — User Authentication

**Branch**: `001-user-auth` | **Date**: 2026-06-09 | **Spec**: [spec.md](spec.md)

**Input**: Platform overlay spec from `.specify/specs/001-user-auth/spec.md`

## Summary

Implement user registration, login, session maintenance, token refresh, and logout for the `networking-web` Next.js 14 App Router platform. NextAuth.js with `CredentialsProvider` handles session lifecycle, storing an HS256 access token and opaque refresh token inside an encrypted httpOnly cookie. Token rotation logic lives in `lib/tokens.ts` and is called directly by both the `jwt()` callback and the `POST /api/auth/refresh` Route Handler. The shared REST API contract (`contracts/auth-api.md`) is honoured by three Route Handlers (`register`, `refresh`, `logout`) that serve non-web clients. The web login + register UI uses server components backed by `"use client"` form components.

## Technical Context

| Item | Value |
|------|-------|
| Framework | Next.js 14 App Router |
| Language | TypeScript 5.x, `strict: true` |
| Auth library | NextAuth.js 4.x |
| ORM | Prisma 5.x |
| Database | PostgreSQL 15+ |
| Password hashing | bcryptjs (cost 12) |
| Input validation | Zod 3.x |
| Styling | Tailwind CSS 3.x |
| Testing | Jest + React Testing Library |
| Target platform | Node.js 20+, browser (web) |
| Performance goal | Login < 2 s, registration < 3 s (shared spec SC-001, SC-002) |
| Constraints | httpOnly cookies only; no localStorage; `strict: true` TypeScript with zero errors |

## Constitution Check

| Principle | Verdict | Notes |
|-----------|---------|-------|
| I. Speed of Capture First | ✅ PASS | Auth is infrastructure; does not touch the capture flow |
| II. Offline-First on Mobile | ✅ PASS | Web is online-first; httpOnly cookie available on reconnect |
| III. Real-Time Cross-Device Sync | ✅ PASS | Auth uses REST + NextAuth.js callbacks only; no WebSocket |
| IV. Simplicity Over Features | ✅ PASS | CredentialsProvider only; no social login, email verify, or OTP |
| V. API-Driven Data Model | ✅ PASS | `authorize` uses Prisma server-side; REST endpoints cover non-web clients |
| Web: httpOnly cookies only | ✅ PASS | Tokens stored in NextAuth.js signed cookie; no localStorage |
| Web: NextAuth.js exclusively | ✅ PASS | No custom auth middleware; all session logic routes through NextAuth.js |
| Web: Prisma for all DB access | ✅ PASS | All User/RefreshToken access via Prisma; no raw SQL |
| Web: Server components default | ✅ PASS | LoginForm and RegisterForm are the only `"use client"` boundaries |

**All gates pass.**

## Project Structure

```
app/
  (auth)/
    login/
      page.tsx                  # Server component — passes searchParams.error to LoginForm
      LoginForm.tsx             # "use client" — useSearchParams + signIn() + event handlers
    register/
      page.tsx                  # Server component — renders RegisterForm
      RegisterForm.tsx          # "use client" — fetch /api/auth/register + signIn() on success
  api/
    auth/
      [...nextauth]/
        route.ts                # NextAuth.js catch-all (GET + POST)
      register/
        route.ts                # POST /api/auth/register
        route.test.ts           # Jest: happy path + 409 duplicate email
      refresh/
        route.ts                # POST /api/auth/refresh
        route.test.ts           # Jest: happy path + 401 invalid token
      logout/
        route.ts                # POST /api/auth/logout
        route.test.ts           # Jest: happy path + 401 missing/invalid access token
  dashboard/
    page.tsx                    # Protected — server component, session required
middleware.ts                   # Route protection via getToken()
lib/
  auth.ts                       # NextAuth.js authOptions
  prisma.ts                     # Prisma client singleton
  tokens.ts                     # All token/password utilities
types/
  next-auth.d.ts                # JWT + Session + User type augmentation
prisma/
  schema.prisma                 # User + RefreshToken models
  migrations/                   # Prisma migration history
.env.local                      # DATABASE_URL, NEXTAUTH_SECRET, NEXTAUTH_URL, JWT_SECRET
```

## Complexity Tracking

No constitution violations. Table omitted.

---

## Phase 0 — Dependencies & Environment

**Goal**: Install all packages and configure environment variables. Blocks everything.

### 0.1 Install dependencies

```bash
npm install next-auth @prisma/client bcryptjs jsonwebtoken zod
npm install --save-dev prisma @types/bcryptjs @types/jsonwebtoken ts-jest @testing-library/react @testing-library/jest-dom jest jest-environment-jsdom
```

### 0.2 Environment variables

Create `.env.local`:

```
DATABASE_URL=postgresql://user:password@localhost:5432/networking_web
NEXTAUTH_SECRET=<32-byte random hex>    # NextAuth.js cookie encryption
NEXTAUTH_URL=http://localhost:3000
JWT_SECRET=<32-byte random hex>         # Access token signing — MUST differ from NEXTAUTH_SECRET
```

`NEXTAUTH_SECRET` and `JWT_SECRET` are distinct. `NEXTAUTH_SECRET` encrypts the NextAuth.js session cookie. `JWT_SECRET` signs the HS256 access tokens that form the shared API contract.

---

## Phase 1 — Prisma Schema & Migration

**Blocks**: Phase 3 (token utilities use Prisma models).

### 1.1 `prisma/schema.prisma`

```prisma
generator client {
  provider = "prisma-client-js"
}

datasource db {
  provider = "postgresql"
  url      = env("DATABASE_URL")
}

model User {
  id            String         @id @default(uuid())
  email         String         @unique
  passwordHash  String
  createdAt     DateTime       @default(now())
  refreshTokens RefreshToken[]
}

model RefreshToken {
  id            String    @id @default(uuid())
  userId        String
  token         String    @unique
  expiresAt     DateTime
  invalidatedAt DateTime?
  createdAt     DateTime  @default(now())
  user          User      @relation(fields: [userId], references: [id], onDelete: Cascade)

  @@index([userId])
  @@index([expiresAt])
}
```

Field mapping to shared data model:

| Prisma field | Shared spec field | Notes |
|---|---|---|
| `User.id` | `id` | UUID, PK, auto-generated |
| `User.email` | `email` | Unique, lowercase-normalized |
| `User.passwordHash` | `password_hash` | bcrypt output, cost 12 |
| `User.createdAt` | `created_at` | Immutable after creation |
| `RefreshToken.userId` | `user_id` | FK → User.id, cascade delete |
| `RefreshToken.token` | `token` | Unique opaque string |
| `RefreshToken.expiresAt` | `expires_at` | now() + 30 days |
| `RefreshToken.invalidatedAt` | `invalidated_at` | NULL = active |

### 1.2 Migration

```bash
npx prisma migrate dev --name init-user-auth
npx prisma generate
```

Verify: `users` and `refresh_tokens` tables exist with correct columns and all four indexes (`users.email` unique, `refresh_tokens.token` unique, `refresh_tokens.user_id` index, `refresh_tokens.expires_at` index).

---

## Phase 2 — Prisma Client Singleton (`lib/prisma.ts`)

**Blocks**: Phase 3. Independent of Phase 1 to write; requires Phase 1 to run.

```typescript
import { PrismaClient } from '@prisma/client'

const globalForPrisma = globalThis as unknown as { prisma: PrismaClient }

export const prisma =
  globalForPrisma.prisma ?? new PrismaClient()

if (process.env.NODE_ENV !== 'production') globalForPrisma.prisma = prisma
```

The singleton pattern prevents multiple Prisma Client instances during Next.js hot-reload in development.

---

## Phase 3 — Core Utilities (`lib/tokens.ts`)

**Blocks**: Phase 4 (NextAuth.js config) and all Route Handlers. Can run in parallel with Phase 2 writing-wise; requires Phase 1 schema to be in place for `rotateRefreshToken`.

### 3.1 Exported function signatures

```typescript
// Password utilities
export async function hashPassword(plain: string): Promise<string>
export async function verifyPassword(plain: string, hash: string): Promise<boolean>

// Access token utilities
export function signAccessToken(payload: { sub: string; email: string }): string
export function verifyAccessToken(token: string): { sub: string; email: string; iat: number; exp: number } | null

// Refresh token utilities
export function generateRefreshToken(): string

// Compound operations
export async function validateCredentials(
  email: string,
  password: string
): Promise<{ id: string; email: string } | null>

export async function issueTokenPair(
  userId: string,
  email: string
): Promise<{ accessToken: string; refreshToken: string; accessTokenExpiry: number }>

export async function rotateRefreshToken(
  oldToken: string
): Promise<{ accessToken: string; refreshToken: string; accessTokenExpiry: number } | null>

export async function invalidateRefreshToken(token: string): Promise<void>
```

### 3.2 Implementation notes

**`hashPassword`**: `bcrypt.hash(plain, 12)` — cost factor 12 per shared data model.

**`verifyPassword`**: `bcrypt.compare(plain, hash)` — timing-safe via bcrypt internals.

**`signAccessToken`**: `jwt.sign({ sub, email }, process.env.JWT_SECRET!, { algorithm: 'HS256', expiresIn: 3600 })` — matches shared data model claims (`sub`, `email`, `iat`, `exp`).

**`verifyAccessToken`**: `jwt.verify(token, process.env.JWT_SECRET!, { algorithms: ['HS256'] })` wrapped in try/catch — returns null on any failure (expired, malformed, wrong secret).

**`generateRefreshToken`**: `crypto.randomBytes(32).toString('hex')` — 64-char hex string.

**`validateCredentials`**:
1. Normalize email to lowercase.
2. `prisma.user.findUnique({ where: { email } })` — if null, return null.
3. `verifyPassword(password, user.passwordHash)` — if false, return null.
4. Return `{ id: user.id, email: user.email }`.

**Important**: Both "user not found" and "wrong password" return null. Do not distinguish between them (shared spec Decision 4, prevents email enumeration).

**`issueTokenPair`**:
1. `generateRefreshToken()`.
2. Prisma insert into `refresh_tokens`: `{ userId, token, expiresAt: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000) }`.
3. `signAccessToken({ sub: userId, email })`.
4. Return `{ accessToken, refreshToken, accessTokenExpiry: Date.now() + 3600 * 1000 }`.

**`rotateRefreshToken`**:
1. `prisma.refreshToken.findUnique({ where: { token: oldToken } })` — if null, return null.
2. If `invalidatedAt !== null` or `expiresAt < new Date()`, return null.
3. In a Prisma `$transaction`:
   - `prisma.refreshToken.update({ where: { id }, data: { invalidatedAt: new Date() } })`
   - `prisma.refreshToken.create({ data: { userId, token: generateRefreshToken(), expiresAt: ... } })`
4. `signAccessToken({ sub: userId, email })`.
5. Return new token pair + expiry. `userId` and `email` come from the User relation — include `user: true` in the `findUnique` select.

**`invalidateRefreshToken`**: `prisma.refreshToken.updateMany({ where: { token, invalidatedAt: null }, data: { invalidatedAt: new Date() } })` — used by the web logout flow.

---

## Phase 4 — NextAuth.js Configuration

**Blocks**: Phase 5 (catch-all route) and Phase 7 (UI). Independent of Route Handlers (Phases 5a–5c).

### 4.1 `types/next-auth.d.ts`

Must be defined before `lib/auth.ts` to avoid TypeScript errors.

```typescript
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
```

### 4.2 `lib/auth.ts`

```typescript
export const authOptions: NextAuthOptions = {
  providers: [
    CredentialsProvider({
      name: 'credentials',
      credentials: {
        email: { label: 'Email', type: 'email' },
        password: { label: 'Password', type: 'password' },
      },
      async authorize(credentials) {
        // 1. Zod parse — schema: { email: z.string().email(), password: z.string().min(8) }
        //    Return null on parse failure (triggers CredentialsSignin — not a validation route)
        // 2. validateCredentials(email, password)
        //    Return null on failure — NextAuth.js maps null → redirect to /login?error=CredentialsSignin
        // 3. issueTokenPair(user.id, user.email)
        // 4. Return { id, email, accessToken, refreshToken, accessTokenExpiry }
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
      // Initial sign-in: user object is present — embed tokens
      if (user) {
        return {
          ...token,
          accessToken: user.accessToken,
          refreshToken: user.refreshToken,
          accessTokenExpiry: user.accessTokenExpiry,
        }
      }

      // Subsequent reads: check expiry
      if (Date.now() < token.accessTokenExpiry) {
        return token
      }

      // Access token expired — rotate via lib/tokens.ts (no HTTP hop)
      const result = await rotateRefreshToken(token.refreshToken)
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
```

### 4.3 `app/api/auth/[...nextauth]/route.ts`

```typescript
import NextAuth from 'next-auth'
import { authOptions } from '@/lib/auth'
const handler = NextAuth(authOptions)
export { handler as GET, handler as POST }
```

---

## Phase 5 — REST API Route Handlers

All three handlers are independent of each other and can be implemented in parallel after Phase 3. Each requires a Jest test file.

### 5a. `app/api/auth/register/route.ts`

Request: `POST /api/auth/register` with `X-Sync-Version: 1`  
Body: `{ email: string, password: string }`

Logic:
1. Check `X-Sync-Version` header — `400 UNSUPPORTED_VERSION` if missing or not `"1"`.
2. Zod parse body — `400 VALIDATION_ERROR` with field errors if invalid.
   ```typescript
   const schema = z.object({
     email: z.string().email('Invalid email format.'),
     password: z.string().min(8, 'Password must be at least 8 characters.'),
   })
   ```
3. Normalize email to lowercase.
4. `prisma.user.findUnique({ where: { email } })` — `409 EMAIL_ALREADY_EXISTS` if found.
5. `hashPassword(password)`.
6. `prisma.user.create({ data: { email, passwordHash } })`.
7. `issueTokenPair(user.id, user.email)`.
8. Return `201` with `{ access_token, token_type: 'Bearer', expires_in: 3600, refresh_token }`.

Error shapes per `contracts/auth-api.md`:
- `400` → `{ error: 'VALIDATION_ERROR', fields: { [field]: message } }`
- `409` → `{ error: 'EMAIL_ALREADY_EXISTS', message: '...' }`

Test file covers:
- Happy path: valid input → `201` with token payload
- Duplicate email → `409 EMAIL_ALREADY_EXISTS`
- Missing password → `400 VALIDATION_ERROR`
- Missing `X-Sync-Version` → `400 UNSUPPORTED_VERSION`

### 5b. `app/api/auth/refresh/route.ts`

Request: `POST /api/auth/refresh` with `X-Sync-Version: 1`  
Body: `{ refresh_token: string }`

Logic:
1. Check `X-Sync-Version` header.
2. Zod parse body — `{ refresh_token: z.string().min(1) }`.
3. `rotateRefreshToken(refresh_token)`.
4. If null → `401 INVALID_REFRESH_TOKEN`.
5. Return `200` with new token pair.

Test file covers:
- Happy path: valid refresh token → `200` with new token pair + old token now invalid
- Expired/revoked token → `401 INVALID_REFRESH_TOKEN`
- Missing body field → `400` (or `401` — Zod validation failure)

### 5c. `app/api/auth/logout/route.ts`

Request: `POST /api/auth/logout` with `Authorization: Bearer <access_token>` and `X-Sync-Version: 1`  
Body: `{ refresh_token: string }`

Logic:
1. Check `X-Sync-Version` header.
2. Extract `Authorization` header — `401 UNAUTHORIZED` if missing.
3. `verifyAccessToken(bearerToken)` — `401 UNAUTHORIZED` if null (expired/invalid).
4. Zod parse body — `{ refresh_token: z.string().min(1) }`.
5. `invalidateRefreshToken(refresh_token)` — idempotent; no error if token already invalidated or not found.
6. Return `204 No Content`.

Test file covers:
- Happy path: valid access token + valid refresh token → `204`
- Missing `Authorization` header → `401 UNAUTHORIZED`
- Invalid/expired access token → `401 UNAUTHORIZED`

---

## Phase 6 — Middleware (`middleware.ts`)

**Blocks**: Protected route access. Depends on Phase 4 (NextAuth.js config must be in place for `getToken` to work).

```typescript
import { getToken } from 'next-auth/jwt'
import { NextResponse } from 'next/server'
import type { NextRequest } from 'next/server'

export async function middleware(request: NextRequest) {
  const token = await getToken({ req: request })

  if (!token || token.error === 'RefreshTokenExpired') {
    const loginUrl = new URL('/login', request.url)
    loginUrl.searchParams.set('callbackUrl', request.nextUrl.pathname)
    return NextResponse.redirect(loginUrl)
  }

  return NextResponse.next()
}

export const config = {
  matcher: ['/dashboard/:path*'],
}
```

The `matcher` list expands as new protected routes are added in future features. No changes to this file are required for the auth feature itself.

---

## Phase 7 — UI Pages

Depends on Phase 4 (NextAuth.js must be configured for `signIn()` to work).

### 7.1 Login page

**`app/(auth)/login/page.tsx`** (server component):
```typescript
import { LoginForm } from './LoginForm'
import { Suspense } from 'react'

export default function LoginPage() {
  return (
    <main>
      <Suspense>
        <LoginForm />
      </Suspense>
    </main>
  )
}
```

`Suspense` is required because `LoginForm` uses `useSearchParams()`, which must be wrapped.

**`app/(auth)/login/LoginForm.tsx`** (`"use client"` — `useSearchParams` + event handlers):

Responsibilities:
- Controlled form with email and password fields.
- On submit: `signIn('credentials', { email, password, callbackUrl: '/dashboard' })`.
  - NextAuth.js redirects to `/dashboard` on success, `/login?error=CredentialsSignin` on failure — no need for `redirect: false`.
- `useSearchParams()` reads `error` from URL. When `error === 'CredentialsSignin'`, render: "Email or password is incorrect."
- `X-Sync-Version` header is not needed here — `signIn()` calls the NextAuth.js handler internally, not the REST API.
- Include a link to the register page.

RTL test: submit with invalid credentials → error message appears; submit with valid credentials → (mock `signIn`) called with correct args.

### 7.2 Register page

**`app/(auth)/register/page.tsx`** (server component): renders `<RegisterForm />`.

**`app/(auth)/register/RegisterForm.tsx`** (`"use client"` — event handlers + local state):

Responsibilities:
- Controlled form with email and password fields.
- Client-side Zod validation before fetch (email format, password ≥ 8 chars) — surface field errors immediately without a round-trip.
- On submit: `fetch('/api/auth/register', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Sync-Version': '1' }, body: JSON.stringify({ email, password }) })`.
- On `201`: call `signIn('credentials', { email, password, callbackUrl: '/dashboard' })` to establish the NextAuth.js session.
- On `409 EMAIL_ALREADY_EXISTS`: render "An account with this email address already exists."
- On `400 VALIDATION_ERROR`: render per-field errors from the `fields` object.
- Include a link to the login page.

RTL test: submit with duplicate email → error message appears; submit with valid new email → `signIn` called.

### 7.3 Dashboard stub

**`app/dashboard/page.tsx`** (server component):
```typescript
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { redirect } from 'next/navigation'

export default async function DashboardPage() {
  const session = await getServerSession(authOptions)
  if (!session) redirect('/login')
  if (session.error === 'RefreshTokenExpired') redirect('/login')
  return <main><h1>Dashboard</h1></main>
}
```

This is a minimal stub — the real dashboard is defined in a future contacts feature. The double-check on session is a defence-in-depth measure; middleware handles the primary redirect.

---

## Phase 8 — Web Logout Flow

The web logout is not a Route Handler call from the browser — it uses NextAuth.js `signOut()`. A server action handles refresh token invalidation before sign-out.

**`app/dashboard/LogoutButton.tsx`** (`"use client"` — requires `signOut()`):
```typescript
async function handleLogout() {
  await logoutAction()       // Server Action — invalidates refresh token server-side
  await signOut({ callbackUrl: '/login' })
}
```

**Problem**: The `refreshToken` is not exposed in the NextAuth.js `Session` object (only `accessToken` and `error` are exposed per the type augmentation). The refresh token must not be surfaced to client-side JavaScript.

**Resolution**: Logout is implemented as a Server Action:
```typescript
// app/dashboard/actions.ts
'use server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { getToken } from 'next-auth/jwt'
import { invalidateRefreshToken } from '@/lib/tokens'

export async function logoutAction() {
  const token = await getToken({ req: /* headers */ })
  if (token?.refreshToken) {
    await invalidateRefreshToken(token.refreshToken)
  }
  // signOut is called client-side after this action resolves
}
```

`LogoutButton.tsx` calls the server action then `signOut({ callbackUrl: '/login' })`. The refresh token never leaves the server.

---

## Sequencing & Dependency Graph

```
Phase 0 (deps + env)
  └── Phase 1 (prisma schema + migration)
        └── Phase 2 (prisma singleton) ──┐
        └── Phase 3 (lib/tokens.ts) ─────┤
              ├── Phase 4 (lib/auth.ts) ──┤
              │     ├── Phase 5a/b/c (route handlers) ← also needs Phase 3
              │     ├── Phase 6 (middleware)
              │     └── Phase 7 (UI pages)
              └── Phase 8 (logout server action)
```

**Parallel opportunities**:
- Phase 2 and Phase 3 writing can proceed in parallel after Phase 1.
- Phase 5a, 5b, 5c are independent of each other — implement in parallel after Phase 3.
- Phase 6 and Phase 7 can proceed in parallel after Phase 4.
- Jest tests for each Route Handler are written alongside the handler itself.

**MVP checkpoint** (after Phase 5a + Phase 7.2):
Registration form → `POST /api/auth/register` → session cookie set → redirected to `/dashboard`. Validate acceptance scenario S1 before proceeding.

---

## Spec Gaps & Notes

### G1 — `X-Sync-Version` on internal calls
The spec states the header MUST be included on calls to REST endpoints. `rotateRefreshToken()` is now a direct Prisma call (no HTTP), so the header is irrelevant there. The header is enforced only on the three public-facing Route Handlers (`register`, `refresh`, `logout`) and on the `RegisterForm` fetch call. No gap — just worth making explicit.

### G2 — `refreshToken` not exposed to client
The `Session` type exposes `accessToken` (needed for API calls from client components in future features) but not `refreshToken`. The refresh token must never be accessible to client-side JavaScript. Logout requires a Server Action to access the token via `getToken()` server-side. This is the correct security posture and is reflected in Phase 8.

### G3 — `POST /api/auth/login` Route Handler
The shared API contract defines `POST /api/auth/login` as an endpoint. This plan does not implement a separate `/api/auth/login` Route Handler because the web platform validates credentials inside NextAuth.js's `authorize` function via Prisma directly. If a `/api/auth/login` REST endpoint is needed for iOS compatibility, it should be defined in a separate non-NextAuth.js Route Handler that calls `validateCredentials()` + `issueTokenPair()` — the token pair would be returned in the response body, not set as a cookie. This is a future concern and out of scope for this overlay (iOS has its own platform overlay).

### G4 — `Suspense` wrapper for `LoginForm`
Next.js requires any component using `useSearchParams()` to be wrapped in `<Suspense>`. The server component `page.tsx` must provide this wrapper or the build will fail. Noted in Phase 7.1.
