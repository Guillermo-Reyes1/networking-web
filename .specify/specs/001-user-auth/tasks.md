---
description: "Task list for Web Platform Overlay — User Authentication"
---

# Tasks: Web Platform Overlay — User Authentication

**Input**: Design documents from `.specify/specs/001-user-auth/`

**Prerequisites**: plan.md ✅ | spec.md ✅ | shared spec.md ✅ | shared data-model.md ✅ | shared contracts/auth-api.md ✅ | shared research.md ✅

**Platform note**: This is a web platform overlay. Tasks reference both the shared spec requirement (FR-XXX, SC-XXX) and the concrete `networking-web` file paths. All output is in `networking-web` only — nothing is written to `specs/`.

**Tests**: Every Route Handler under `app/api/auth/` requires a Jest test file covering the happy path and the 401 auth failure (web platform constitution). RTL tests required for `LoginForm.tsx` and `RegisterForm.tsx`. Test tasks are explicit and not deferred.

**Organization**: Tasks are grouped by phase. Each phase has a clear dependency statement. Phases 5, 6, and 8 contain independently runnable user-story groups. Checkpoints call out when to validate an acceptance scenario before proceeding.

## Format: `[ID] [P?] [Story?] Description`

- **[P]**: Can run in parallel with other [P] tasks in the same phase (no incomplete predecessor)
- **[US1/US2/US3]**: Maps to Registration / Login / Session Maintenance & Logout user story

---

## Phase 1: Setup

**Purpose**: Install all packages and configure environment. Nothing else can start until this phase is complete.

**⚠️ CRITICAL: Blocks all subsequent phases.**

- [ ] T001 Install runtime dependencies: `npm install next-auth @prisma/client bcryptjs jsonwebtoken zod`
- [ ] T002 [P] Install dev dependencies: `npm install --save-dev prisma @types/bcryptjs @types/jsonwebtoken ts-jest @testing-library/react @testing-library/jest-dom jest jest-environment-jsdom`
- [ ] T003 [P] Create `.env.local` with four required variables: `DATABASE_URL` (PostgreSQL connection string), `NEXTAUTH_SECRET` (32-byte hex — cookie encryption), `NEXTAUTH_URL` (e.g. `http://localhost:3000`), `JWT_SECRET` (32-byte hex — access token signing; MUST differ from `NEXTAUTH_SECRET`)
- [ ] T004 [P] Verify `tsconfig.json` has `"strict": true` — required by web platform constitution; zero TypeScript errors must pass before any PR merge

**Checkpoint**: All four env vars present in `.env.local`. `npm run dev` starts without errors.

---

## Phase 2: Database

**Purpose**: Define the Prisma schema and run the initial migration. Blocks Phase 3 (token utilities require generated Prisma client types).

**⚠️ CRITICAL: Blocks Phase 3.**

- [ ] T005 Write `prisma/schema.prisma` with `User` model (`id` UUID PK `@default(uuid())`, `email` String unique, `passwordHash` String, `createdAt` DateTime `@default(now())`, `refreshTokens RefreshToken[]`) — per shared `data-model.md` User entity
- [ ] T006 Write `prisma/schema.prisma` `RefreshToken` model (`id` UUID PK, `userId` String FK → User cascade delete, `token` String unique, `expiresAt` DateTime, `invalidatedAt` DateTime?, `createdAt` DateTime `@default(now())`) with `@@index([userId])` and `@@index([expiresAt])` — per shared `data-model.md` RefreshToken entity
- [ ] T007 Run `npx prisma migrate dev --name init-user-auth` and `npx prisma generate` — verify both tables and all four indexes exist in PostgreSQL

**Checkpoint**: `\d users` and `\d refresh_tokens` in psql show correct columns and indexes before proceeding.

---

## Phase 3: Core Library

**Purpose**: Implement `lib/prisma.ts` and all `lib/tokens.ts` utilities. Every subsequent phase depends on these. T008 through T011 can run in parallel; T012–T015 have internal ordering.

**⚠️ CRITICAL: Blocks Phases 4 and 5.**

- [ ] T008 Implement `lib/prisma.ts` — Prisma client singleton using `globalThis` pattern to prevent multiple instances during Next.js hot-reload in development
- [ ] T009 [P] Implement `lib/tokens.ts` password utilities: `hashPassword(plain: string): Promise<string>` (bcrypt.hash cost 12, FR-015) and `verifyPassword(plain: string, hash: string): Promise<boolean>` (bcrypt.compare, timing-safe)
- [ ] T010 [P] Implement `lib/tokens.ts` access token utilities: `signAccessToken({ sub, email }: { sub: string; email: string }): string` (jwt.sign HS256, `JWT_SECRET`, `expiresIn: 3600`, claims `sub`/`email`/`iat`/`exp` per shared `data-model.md`) and `verifyAccessToken(token: string): { sub: string; email: string; iat: number; exp: number } | null` (jwt.verify wrapped in try/catch — return null on any failure, FR-007, FR-011)
- [ ] T011 [P] Implement `lib/tokens.ts` `generateRefreshToken(): string` — `crypto.randomBytes(32).toString('hex')` — 64-char cryptographically random hex string (FR-003, FR-006)
- [ ] T012 Implement `lib/tokens.ts` `validateCredentials(email: string, password: string): Promise<{ id: string; email: string } | null>` — normalize email to lowercase, `prisma.user.findUnique({ where: { email } })`, return null if not found, `verifyPassword()`, return null if mismatch; BOTH failure cases return null (no distinction — FR-005, shared research Decision 4) (depends on T008, T009)
- [ ] T013 Implement `lib/tokens.ts` `issueTokenPair(userId: string, email: string): Promise<{ accessToken: string; refreshToken: string; accessTokenExpiry: number }>` — `generateRefreshToken()`, `prisma.refreshToken.create({ data: { userId, token, expiresAt: new Date(Date.now() + 30*24*60*60*1000) } })`, `signAccessToken({ sub: userId, email })`, return `{ accessToken, refreshToken, accessTokenExpiry: Date.now() + 3600*1000 }` (FR-003, FR-006, FR-011, FR-012) (depends on T008, T010, T011)
- [ ] T014 Implement `lib/tokens.ts` `rotateRefreshToken(oldToken: string): Promise<{ accessToken: string; refreshToken: string; accessTokenExpiry: number } | null>` — `prisma.refreshToken.findUnique({ where: { token: oldToken }, include: { user: true } })`, return null if row not found; return null if `invalidatedAt !== null` (FR-010); return null if `expiresAt < new Date()` (FR-012); Prisma `$transaction`: update old row `invalidatedAt = new Date()`, create new RefreshToken row; `signAccessToken`; return new triple (FR-008) (depends on T008, T010, T011, T013)
- [ ] T015 [P] Implement `lib/tokens.ts` `invalidateRefreshToken(token: string): Promise<void>` — `prisma.refreshToken.updateMany({ where: { token, invalidatedAt: null }, data: { invalidatedAt: new Date() } })` — idempotent; no error if already invalidated (FR-009) (depends on T008)

**Checkpoint**: All functions in `lib/tokens.ts` compile with zero TypeScript errors under `strict: true`.

---

## Phase 4: NextAuth.js Configuration

**Purpose**: Define type augmentation and `authOptions`. Blocks the NextAuth.js catch-all route, middleware, and all UI pages. Can begin writing once Phase 3 types are known; requires Phase 3 to run.

**⚠️ CRITICAL: Blocks Phases 5d (catch-all), 6, and 7.**

- [ ] T016 Create `types/next-auth.d.ts` — augment `Session` (add `accessToken: string`, `error?: 'RefreshTokenExpired'`, `user.id: string`), `User` (add `accessToken`, `refreshToken`, `accessTokenExpiry`), and `JWT` (add `accessToken`, `refreshToken`, `accessTokenExpiry`, `error?: 'RefreshTokenExpired'`) interfaces
- [ ] T017 Implement `lib/auth.ts` `CredentialsProvider` `authorize` function: Zod parse `credentials` (`email: z.string().email()`, `password: z.string().min(1)`); call `validateCredentials(email, password)`; return null on failure (maps to `CredentialsSignin` error per spec S4, S5); call `issueTokenPair(user.id, user.email)`; return `{ id, email, accessToken, refreshToken, accessTokenExpiry }` (FR-004, FR-005, FR-006) (depends on T016, T012, T013)
- [ ] T018 Implement `lib/auth.ts` `jwt()` callback: on initial sign-in (when `user` is present) embed `accessToken`, `refreshToken`, `accessTokenExpiry` into the token; on subsequent reads check `Date.now() < token.accessTokenExpiry` and return early if still valid; call `rotateRefreshToken(token.refreshToken)` when expired; return `{ ...token, error: 'RefreshTokenExpired' }` if rotate returns null (spec S7, S8, FR-008, FR-010) (depends on T014, T017)
- [ ] T019 Implement `lib/auth.ts` `session()` callback: set `session.user.id = token.sub!`, `session.accessToken = token.accessToken`, propagate `session.error = token.error` when present (needed by middleware for S8 detection) (depends on T018)
- [ ] T020 Set `session: { strategy: 'jwt' }` and `pages: { signIn: '/login', signOut: '/login' }` in `authOptions` — no `Session`, `Account`, or `VerificationToken` tables required (spec decision 1)

**Checkpoint**: `lib/auth.ts` compiles with zero TypeScript errors. `types/next-auth.d.ts` resolves all augmented types.

---

## Phase 5: API Route Handlers

**Purpose**: Implement the REST endpoints that honour the shared `contracts/auth-api.md`. Tasks 5a–5c are independent of each other and Phase 4. Task 5d requires Phase 4. All four can be parallelised after their respective predecessors.

### 5a — Register (US1)

- [ ] T021 [P][US1] Implement `app/api/auth/register/route.ts` (`POST`): (1) check `X-Sync-Version` header — `400 UNSUPPORTED_VERSION` if missing or not `"1"` (FR-013); (2) Zod parse body `{ email: z.string().email(), password: z.string().min(8) }` — `400 VALIDATION_ERROR` with `fields` object on failure (FR-014); (3) normalize email to lowercase; (4) `prisma.user.findUnique({ where: { email } })` — `409 EMAIL_ALREADY_EXISTS` if found (FR-002); (5) `hashPassword(password)`, `prisma.user.create(...)`, `issueTokenPair(...)` (FR-001, FR-003, FR-015); (6) return `201` with `{ access_token, token_type: 'Bearer', expires_in: 3600, refresh_token }` per `contracts/auth-api.md` (depends on T013, T009)

### 5b — Refresh (US3)

- [ ] T022 [P][US3] Implement `app/api/auth/refresh/route.ts` (`POST`): (1) `X-Sync-Version` check — `400 UNSUPPORTED_VERSION` (FR-013); (2) Zod parse body `{ refresh_token: z.string().min(1) }`; (3) call `rotateRefreshToken(refresh_token)` — `401 INVALID_REFRESH_TOKEN` if null (FR-010, FR-012); (4) return `200` with new token pair per `contracts/auth-api.md` (FR-008) (depends on T014)

### 5c — Logout (US3)

- [ ] T023 [P][US3] Implement `app/api/auth/logout/route.ts` (`POST`): (1) `X-Sync-Version` check (FR-013); (2) extract `Authorization: Bearer <token>` header — `401 UNAUTHORIZED` if missing; (3) `verifyAccessToken(bearerToken)` — `401 UNAUTHORIZED` if null (FR-007); (4) Zod parse body `{ refresh_token: z.string().min(1) }`; (5) `invalidateRefreshToken(refresh_token)` (FR-009); (6) return `204 No Content` (depends on T010, T015)

### 5d — NextAuth.js catch-all (requires Phase 4)

- [ ] T024 [US1][US2][US3] Implement `app/api/auth/[...nextauth]/route.ts` — `const handler = NextAuth(authOptions); export { handler as GET, handler as POST }` (depends on T020)

---

## Phase 6: Route Handler Tests

**Purpose**: Jest tests required by the web platform constitution. Each test file is independent and can run in parallel with each other and with Phase 7.

- [ ] T025 [P][US1] Write `app/api/auth/register/route.test.ts`: (1) happy path — valid email + password → `201` with `access_token`, `token_type`, `expires_in`, `refresh_token` fields; (2) duplicate email → `409` `{ error: 'EMAIL_ALREADY_EXISTS' }`; (3) password < 8 chars → `400` `{ error: 'VALIDATION_ERROR', fields: { password: '...' } }`; (4) invalid email format → `400` `{ error: 'VALIDATION_ERROR', fields: { email: '...' } }`; (5) missing `X-Sync-Version` → `400` `{ error: 'UNSUPPORTED_VERSION' }`
- [ ] T026 [P][US3] Write `app/api/auth/refresh/route.test.ts`: (1) happy path — valid refresh token → `200` with new token pair, verify old token is now invalid on second call; (2) expired refresh token → `401` `{ error: 'INVALID_REFRESH_TOKEN' }`; (3) revoked (invalidated) token → `401` `{ error: 'INVALID_REFRESH_TOKEN' }`; (4) token not in DB → `401` `{ error: 'INVALID_REFRESH_TOKEN' }`
- [ ] T027 [P][US3] Write `app/api/auth/logout/route.test.ts`: (1) happy path — valid access token + valid refresh token → `204`, refresh token now invalidated; (2) missing `Authorization` header → `401` `{ error: 'UNAUTHORIZED' }`; (3) invalid/expired access token → `401` `{ error: 'UNAUTHORIZED' }`; (4) missing `X-Sync-Version` → `400` `{ error: 'UNSUPPORTED_VERSION' }`

---

## Phase 7: Middleware

**Purpose**: Protect `/dashboard` and future authenticated routes. Requires Phase 4 (NextAuth.js must be configured for `getToken` to resolve).

- [ ] T028 Implement `middleware.ts`: call `getToken({ req: request })`; if token is null OR `token.error === 'RefreshTokenExpired'` redirect to `/login?callbackUrl=<current-path>`; otherwise `NextResponse.next()`; `export const config = { matcher: ['/dashboard/:path*'] }` (spec S6, S8) (depends on T020)

---

## Phase 8: UI Pages

**Purpose**: Login, register, and dashboard stub pages. Login and register can proceed in parallel after Phase 4 + Phase 5d are complete. LogoutButton requires the dashboard page.

### US1 — Registration UI

- [ ] T029 [P][US1] Implement `app/(auth)/register/page.tsx` — server component; import and render `<RegisterForm />`; no `Suspense` needed (RegisterForm does not use `useSearchParams`)
- [ ] T030 [P][US1] Implement `app/(auth)/register/RegisterForm.tsx` — `"use client"` (event handlers + local state); controlled form with email and password fields; client-side Zod pre-validation before fetch; `fetch('/api/auth/register', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Sync-Version': '1' }, body: JSON.stringify({ email, password }) })`; on `201`: call `signIn('credentials', { email, password, callbackUrl: '/dashboard' })` to establish session; on `409`: render "An account with this email address already exists."; on `400 VALIDATION_ERROR`: render per-field errors from `response.fields`; include link to `/login` (spec S1, S2) (depends on T024)
- [ ] T031 [P][US1] Write RTL test for `RegisterForm.tsx`: (1) mock `fetch` returning `409` → "account already exists" message renders; (2) mock `fetch` returning `201` → `signIn` is called with correct args; (3) password < 8 chars client-side → field error renders without fetch call

### US2 — Login UI

- [ ] T032 [P][US2] Implement `app/(auth)/login/page.tsx` — server component; wrap `<LoginForm />` in `<Suspense fallback={null}>` (required by Next.js when child uses `useSearchParams`)
- [ ] T033 [P][US2] Implement `app/(auth)/login/LoginForm.tsx` — `"use client"` (`useSearchParams` + event handlers); controlled form with email and password fields; on submit: `signIn('credentials', { email, password, callbackUrl: '/dashboard' })` with default redirect behaviour (NextAuth.js redirects to `/dashboard` on success, `/login?error=CredentialsSignin` on failure); `useSearchParams().get('error') === 'CredentialsSignin'` → render "Email or password is incorrect." (identical for wrong password and unregistered email — spec S4, S5, shared research Decision 4); include link to `/register` (spec S3, S4, S5) (depends on T024)
- [ ] T034 [P][US2] Write RTL test for `LoginForm.tsx`: (1) render with `?error=CredentialsSignin` in URL → "Email or password is incorrect." renders; (2) render with no error param → error message absent; (3) form submit → `signIn` called with `{ email, password, callbackUrl: '/dashboard' }`

### US3 — Session, Dashboard, Logout UI

- [ ] T035 [US3] Implement `app/dashboard/page.tsx` — server component; `getServerSession(authOptions)`; `redirect('/login')` if session is null or `session.error === 'RefreshTokenExpired'`; render minimal dashboard stub (spec S6, S8) (depends on T020)
- [ ] T036 [US3] Implement `app/dashboard/actions.ts` — `'use server'`; export `async function logoutAction()`: `getToken({ req: headers() })` (Next.js 14 `headers()` from `next/headers`), call `invalidateRefreshToken(token.refreshToken)` — refresh token is never exposed to client JS (spec S8, plan G2) (depends on T015)
- [ ] T037 [US3] Implement `app/dashboard/LogoutButton.tsx` — `"use client"` (requires `signOut()` and click handler); on click: await `logoutAction()`, then `signOut({ callbackUrl: '/login' })`; this server action + signOut pattern ensures refresh token invalidation happens server-side before cookie is cleared (spec S8, FR-009) (depends on T036)

---

## Phase N: Validation

**Purpose**: End-to-end validation of all acceptance scenarios and static checks.

- [ ] T038 Run acceptance scenario S1 — submit registration form with valid new email + password ≥ 8 chars → `User` and `RefreshToken` rows created, session cookie set, browser at `/dashboard`
- [ ] T039 Run acceptance scenario S2 — submit registration form with already-registered email → "An account with this email address already exists." shown, no session cookie, no redirect
- [ ] T040 Run acceptance scenario S3 — submit login form with correct credentials → session cookie set, browser at `/dashboard`
- [ ] T041 Run acceptance scenarios S4 + S5 — wrong password and unregistered email both → "Email or password is incorrect.", no session cookie; message is identical for both
- [ ] T042 Run acceptance scenario S6 — navigate to `/dashboard` without session → redirected to `/login`
- [ ] T043 Run acceptance scenario S7 — manually expire `accessTokenExpiry` in the NextAuth.js cookie (or set a 5s token expiry in dev) → next page render silently refreshes the token, user stays on dashboard
- [ ] T044 Run acceptance scenario S8 — revoke refresh token in DB (`UPDATE refresh_tokens SET invalidated_at = NOW() WHERE ...`), then reload dashboard → redirected to `/login`
- [ ] T045 [P] Run `npx tsc --noEmit` — must exit 0 with zero errors under `strict: true`
- [ ] T046 [P] Run `npx jest` — all Route Handler and RTL tests pass

---

## Dependencies & Execution Order

### Phase Dependencies

| Phase | Depends on | Blocks |
|-------|-----------|--------|
| 1 Setup | — (start here) | Everything |
| 2 Database | Phase 1 | Phase 3 |
| 3 Core Library | Phase 2 | Phases 4, 5a–5c |
| 4 NextAuth.js Config | Phase 3 | Phases 5d, 6, 7, 8 |
| 5a Register handler | Phase 3 | Phase 6 (T025) |
| 5b Refresh handler | Phase 3 | Phase 6 (T026) |
| 5c Logout handler | Phase 3 | Phase 6 (T027) |
| 5d Catch-all | Phase 4 | Phase 8 (UI pages) |
| 6 Route Handler Tests | Phases 5a–5c | Phase N |
| 7 Middleware | Phase 4 | Phase 8 (dashboard) |
| 8 UI Pages | Phases 4 + 5d + 7 | Phase N |
| N Validation | All phases | — (ship gate) |

### Parallel Opportunities

- **Within Phase 3**: T009, T010, T011 (independent utilities), T015 (independent of T012–T014)
- **Within Phase 5**: T021 (register), T022 (refresh), T023 (logout) are fully independent of each other and of Phase 4
- **Within Phase 6**: T025, T026, T027 are fully independent
- **Within Phase 8**: T029–T031 (registration UI), T032–T034 (login UI) — can proceed in parallel after Phase 5d

### MVP Checkpoint (after T021, T030, T024)

`POST /api/auth/register` works → `RegisterForm` submits → session cookie set → `/dashboard` renders.
Validate S1 and S2 before continuing to login UI.

### Incremental Delivery Order

1. Phase 1 + 2 + 3 → infrastructure ready
2. Phase 4 + 5d + T021 + T030 → **S1/S2 validate independently**
3. Phase 4 + T033 + T017 → **S3/S4/S5 validate independently**
4. Phase 7 → **S6 validates independently**
5. Phase 5b + T018/T019 → **S7/S8 validate independently**
6. Phase 5c + T037 → logout flow complete
7. Phase 6 + Phase N → all tests green, TypeScript clean

---

## Functional Requirement Traceability

| Shared Spec FR | Tasks |
|----------------|-------|
| FR-001 Create account with email + password | T021 |
| FR-002 Reject duplicate email (409) | T021 |
| FR-003 Issue access + refresh token on registration | T013, T021 |
| FR-004 Login with email + password | T017, T033 |
| FR-005 Reject wrong credentials (401, generic) | T012, T017 |
| FR-006 Issue new token pair on login | T013, T017 |
| FR-007 Authorize valid non-expired access token | T010, T023 |
| FR-008 Issue new access token on valid refresh | T014, T022 |
| FR-009 Invalidate refresh token on logout | T015, T023, T036 |
| FR-010 Reject invalidated refresh token (401) | T014, T022 |
| FR-011 Access token expires after 1 hour | T010, T013 |
| FR-012 Refresh token expires after 30 days | T013, T014 |
| FR-013 X-Sync-Version header on all endpoints | T021, T022, T023 |
| FR-014 Password minimum 8 characters | T021, T030 |
| FR-015 Passwords hashed (bcrypt cost 12), never stored plain | T009, T021 |
