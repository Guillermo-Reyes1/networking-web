---
id: web-001-user-auth
status: draft
created: 2026-06-09
---

# Web Platform Overlay — User Authentication

**Shared spec**: `specs/specs/001-user-auth/`
**Platform**: Next.js 14 App Router + NextAuth.js + Prisma + PostgreSQL
**Overlay type**: HOW — does not duplicate or supersede the shared spec's WHAT

## Overview

This overlay defines how the shared User Authentication spec is implemented on the `networking-web` stack. The shared spec is authoritative for all functional requirements, acceptance scenarios, API contracts, and the canonical data model. This document covers only the web-platform-specific decisions: NextAuth.js configuration, Prisma schema shape, token storage mechanism, refresh strategy, route structure, and error surface.

## Shared Spec Reference

| Artifact | Path | Authoritative for |
|----------|------|-------------------|
| Functional requirements (FR-001–FR-015) | `specs/specs/001-user-auth/spec.md` | What the system must do |
| Given/When/Then acceptance scenarios | `specs/specs/001-user-auth/spec.md` | Test cases for all user stories |
| Endpoint shapes, error codes, HTTP statuses | `specs/specs/001-user-auth/contracts/auth-api.md` | REST API contract |
| Entity fields, indexes, JWT claims, token state machine | `specs/specs/001-user-auth/data-model.md` | Data model |
| Cross-platform decisions (rotation, generic error) | `specs/specs/001-user-auth/research.md` | Rationale for auth decisions |

## Tech Stack (locked — web platform constitution)

| Layer | Choice |
|-------|--------|
| Framework | Next.js 14 App Router |
| Language | TypeScript (`strict: true`) |
| Auth | NextAuth.js — `CredentialsProvider` only |
| Session strategy | `jwt` |
| ORM | Prisma |
| Database | PostgreSQL |
| Password hashing | bcrypt (cost 12) |
| Input validation | Zod |
| Styling | Tailwind CSS |

## Implementation Decisions

### 1. Session Strategy: `jwt`

NextAuth.js is configured with `session: { strategy: 'jwt' }`. Session state lives entirely inside the NextAuth.js signed-and-encrypted httpOnly cookie — no `Session`, `Account`, or `VerificationToken` tables exist in `schema.prisma` and the NextAuth.js Prisma Adapter is not used.

The NextAuth.js JWT cookie carries three custom fields beyond the default payload:

| Field | Type | Value |
|-------|------|-------|
| `accessToken` | string | HS256 JWT issued by the auth logic (1-hour expiry) |
| `refreshToken` | string | Opaque random string from `refresh_tokens` table |
| `accessTokenExpiry` | number | Unix timestamp (ms) when `accessToken` expires |

### 2. Prisma Schema

Schema lives at `prisma/schema.prisma`. The `User` and `RefreshToken` models mirror the shared data model exactly in Prisma camelCase. No extra fields (`name`, `image`, `emailVerified`) are added.

```prisma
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

### 3. Token Refresh: NextAuth.js `jwt()` Callback

Token refresh is handled inside the `jwt()` callback in `lib/auth.ts`. On every session read the callback checks whether `Date.now() >= token.accessTokenExpiry`. If expired, it calls `rotateRefreshToken()` from `lib/tokens.ts` directly — no HTTP hop — to obtain a new token pair, writes the new `accessToken`, `refreshToken`, and `accessTokenExpiry` back into the NextAuth.js cookie, and returns the updated token.

If the refresh call fails (refresh token expired or revoked), the callback returns the token with an `error: 'RefreshTokenExpired'` field. The `session()` callback propagates this error to the client. Next.js middleware detects a session with `error === 'RefreshTokenExpired'`, clears the cookie, and redirects to `/login`.

Token refresh is fully transparent to the user — no re-entry of credentials is required while the refresh token is valid.

**Why a direct function call and not HTTP**: Rotation logic (invalidate old row, insert new row) lives in `lib/tokens.ts` as `rotateRefreshToken()`. The `jwt()` callback calls it directly via Prisma — no server-to-self HTTP round-trip. The `POST /api/auth/refresh` Route Handler also calls `rotateRefreshToken()`, keeping iOS and web using the same logic from one authoritative source.

### 4. Login Error Surface: NextAuth.js Error Query Param

When the `CredentialsProvider` `authorize` function returns `null` (wrong password or unregistered email), NextAuth.js redirects to `/login?error=CredentialsSignin`. The login page reads the `error` query param via `useSearchParams()` and renders exactly:

> Email or password is incorrect.

This message is identical for wrong password and unregistered email, satisfying the shared spec requirement to not reveal whether an email is registered (shared spec Assumption, `research.md` Decision 4).

**`CredentialsProvider` credential validation path**: The `authorize` function validates credentials directly via Prisma + bcrypt — no HTTP hop to `/api/auth/login`. This avoids the latency of a server-to-self HTTP call during every web login. The `/api/auth/login` Route Handler implements the same logic and serves as the external REST endpoint for non-web clients (iOS).

## Route and File Structure

```
app/
  (auth)/
    login/
      page.tsx              # Server component — renders <LoginForm />
      LoginForm.tsx         # "use client" — requires useSearchParams + event handlers
    register/
      page.tsx              # Server component — renders <RegisterForm />
      RegisterForm.tsx      # "use client" — requires event handlers for form submission
  api/
    auth/
      [...nextauth]/
        route.ts            # NextAuth.js catch-all (GET + POST)
      register/
        route.ts            # POST /api/auth/register — Prisma + bcrypt + token issuance
      refresh/
        route.ts            # POST /api/auth/refresh — token rotation via Prisma
      logout/
        route.ts            # POST /api/auth/logout — refresh token invalidation via Prisma
  dashboard/
    page.tsx                # Protected — requires valid NextAuth.js session
middleware.ts               # Protects /dashboard (and all auth-required routes) via getToken()
lib/
  auth.ts                   # NextAuth.js authOptions — CredentialsProvider, jwt(), session()
  prisma.ts                 # Prisma client singleton
  tokens.ts                 # JWT sign/verify (HS256), bcrypt hash/compare, random token gen,   rotateRefreshToken()
prisma/
  schema.prisma             # User + RefreshToken models
  migrations/               # Prisma migration history
```

**`"use client"` justifications**:
- `LoginForm.tsx` — requires `useSearchParams` to read the `error` query param and `onChange`/`onSubmit` event handlers
- `RegisterForm.tsx` — requires `onChange`/`onSubmit` event handlers and local form state

## Acceptance Scenarios (web platform mapping)

These map the shared spec scenarios to the Next.js + NextAuth.js surface. They do not replace the shared spec scenarios — they document what the web-specific observable behavior is.

### S1 — Successful Registration
**Given** a valid unregistered email and a password ≥ 8 characters,
**When** the user submits the registration form,
**Then** a `User` row and a `RefreshToken` row are created in PostgreSQL, NextAuth.js sets the session cookie with `accessToken`, `refreshToken`, and `accessTokenExpiry`, and the browser is redirected to `/dashboard`.

### S2 — Duplicate Email at Registration
**Given** an email already in the `users` table,
**When** the user submits the registration form,
**Then** the `POST /api/auth/register` route returns `409 EMAIL_ALREADY_EXISTS`, an inline error message is rendered on the registration page, no session cookie is set, and no redirect occurs.

### S3 — Successful Login
**Given** a registered email and the correct password,
**When** the user submits the login form,
**Then** NextAuth.js `authorize` validates credentials via Prisma + bcrypt, sets the session cookie, and the browser is redirected to `/dashboard`.

### S4 — Wrong Password Login
**Given** a registered email and an incorrect password,
**When** the user submits the login form,
**Then** `authorize` returns `null`, NextAuth.js redirects to `/login?error=CredentialsSignin`, and the login page renders "Email or password is incorrect." No session cookie is set.

### S5 — Unregistered Email Login
**Given** an email not present in the `users` table,
**When** the user submits the login form,
**Then** behavior is identical to S4 — same generic message, no session cookie, no hint that the email is unregistered.

### S6 — Unauthenticated Route Access
**Given** a visitor with no valid session cookie,
**When** they navigate to `/dashboard` or any other protected route,
**Then** `middleware.ts` calls `getToken()`, receives `null`, and redirects to `/login`.

### S7 — Transparent Access Token Refresh
**Given** a user with an expired access token but a valid refresh token,
**When** any request causes NextAuth.js to read the session (page render, API route),
**Then** the `jwt()` callback calls `rotateRefreshToken()` from `lib/tokens.ts` directly, stores the new token pair in the cookie, and the request succeeds without prompting the user to log in.

### S8 — Expired Refresh Token
**Given** a user whose refresh token has expired or been revoked,
**When** the `jwt()` callback attempts to refresh,
**Then** it sets `error: 'RefreshTokenExpired'` on the session, middleware detects it, clears the session cookie, and redirects the user to `/login`.

## Non-Goals

- No NextAuth.js Prisma Adapter — `Account`, `Session`, `VerificationToken` tables are not created
- No social login, magic links, or OTP — `CredentialsProvider` only
- No email verification step
- No "log out everywhere" — logout invalidates only the presented refresh token, per shared spec
- No custom JWT signing for the outer NextAuth.js cookie — that is managed entirely by NextAuth.js

## Constraints

- The `X-Sync-Version: 1` header MUST be included on all server-side calls to REST endpoints (`POST /api/auth/register`, `POST /api/auth/refresh`, `POST /api/auth/logout`) per `contracts/auth-api.md`
- Every Route Handler under `app/api/auth/` requires Jest tests for the happy path and the `401` auth failure, per the web platform constitution
- Prisma migrations MUST be committed alongside the schema and application code that requires them — no schema-application splits across commits
- `strict: true` TypeScript must pass with zero errors before any PR is merged

## Constitution Check

| Principle | Verdict | Notes |
|-----------|---------|-------|
| I. Speed of Capture First | ✅ PASS | Auth is infrastructure; does not touch the capture flow |
| II. Offline-First on Mobile | ✅ PASS | Web is online-first; httpOnly cookie is available on reconnect |
| III. Real-Time Cross-Device Sync | ✅ PASS | Auth uses REST + NextAuth.js callbacks only; no WebSocket |
| IV. Simplicity Over Features | ✅ PASS | CredentialsProvider only; no social login, email verify, or OTP |
| V. API-Driven Data Model | ✅ PASS | `authorize` uses Prisma server-side; external REST endpoints cover non-web clients |
| Web: httpOnly cookies only | ✅ PASS | Tokens in NextAuth.js signed cookie; no localStorage or sessionStorage |
| Web: NextAuth.js exclusively | ✅ PASS | No custom auth middleware; all session logic routes through NextAuth.js |
| Web: Prisma for all DB access | ✅ PASS | User and RefreshToken rows accessed via Prisma only; no raw SQL |
| Web: server components default | ✅ PASS | Only LoginForm and RegisterForm are client components; both are justified |
