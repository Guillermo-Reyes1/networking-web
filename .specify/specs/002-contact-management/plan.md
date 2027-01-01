# Implementation Plan: Web Platform Overlay — Contact Management

**Branch**: `002-contact-management` | **Date**: 2026-12-31 | **Spec**: [spec.md](spec.md)

## Summary

Add the `Contact` table, the five REST endpoints from `contracts/contacts-api.md`, and the web screens that use them. The API is built and verified before the UI, as the shared constitution requires. Constitution check: see [spec.md](spec.md#constitution-check); no violations.

## Technical Context

| Item | Value |
|------|-------|
| Framework | Next.js 16 App Router, React 19 |
| Language | TypeScript 5.x, `strict: true` |
| ORM / database | Prisma 5.x / PostgreSQL |
| Validation | Zod 4.x |
| Testing | Jest + React Testing Library |
| New dependencies | None |
| Performance goals | Create and update < 2 s, list < 3 s, single contact < 1 s (shared SC-001–SC-004) |

## Project Structure

```
prisma/schema.prisma              # + Contact model, Priority enum, User.contacts
prisma/migrations/<ts>_add_contacts/
lib/
  api-request.ts                  # Version + Bearer check and body validation for contact routes
  contacts.ts                     # Zod schemas, Contact type, serializer
  api.ts                          # Server-only REST client for pages and actions
  session.ts                      # Reads the session cookie; shared with sign-out
app/
  page.tsx                        # Redirect to /dashboard
  api/contacts/
    route.ts                      # GET (list), POST
    [id]/route.ts                 # GET, PATCH, DELETE
  dashboard/
    page.tsx                      # Contact list
    contacts/
      actions.ts                  # create, update, delete server actions
      ContactForm.tsx             # "use client" — field errors, pending state
      new/page.tsx
      [id]/page.tsx
      [id]/not-found.tsx
      [id]/DeleteContactButton.tsx  # "use client" — confirmation
```

Tests sit next to the code they cover.

## Phase 1 — Database

```prisma
enum Priority {
  hot
  warm
  cold
}

model Contact {
  id           String    @id @default(uuid())
  userId       String
  name         String    @db.VarChar(255)
  company      String?   @db.VarChar(255)
  role         String?   @db.VarChar(255)
  whereMet     String?   @db.VarChar(500)
  dateMet      DateTime? @db.Date
  followUpDate DateTime? @db.Date
  notes        String?
  priority     Priority?
  createdAt    DateTime  @default(now())
  updatedAt    DateTime  @updatedAt
  user         User      @relation(fields: [userId], references: [id], onDelete: Cascade)

  @@index([userId])
  @@index([userId, createdAt])
}
```

`User` gains `contacts Contact[]`. Existing tables are not altered.

**Database safety**: `.env` and `.env.local` both point to the Neon database, so a plain `prisma migrate dev` would change it. Create and test the migration against a local database by overriding `DATABASE_URL` and `SHADOW_DATABASE_URL`. Apply it to Neon with `prisma migrate deploy` only after the owner approves.

## Phase 2 — API

**`lib/api-request.ts`** exports `authenticate()`, which returns the user ID or an error response, plus `validate()` and `readJson()` for request input. `authenticate()` checks in this order: version header (`400 UNSUPPORTED_VERSION`), then Bearer token (`401 UNAUTHORIZED`). Responses include the contract's `message` text. The auth routes keep their own checks.

**`lib/contacts.ts`**
- `createContactSchema`: `name` required; all other fields optional and nullable.
- `updateContactSchema`: every field optional; `name` cannot be `null`.
- Strings are trimmed before length checks, and empty optional strings become `null`.
- `serializeContact()` maps a row to the contract's snake_case shape, with dates as `YYYY-MM-DD`. It does not include `user_id`.

| Endpoint | Behaviour |
|----------|-----------|
| `GET /api/contacts` | Validate `page` ≥ 1 and `page_size` 1–100; count first, then query rows only if the page exists |
| `POST /api/contacts` | Validate, create with `userId` from the token, return `201` |
| `GET /api/contacts/:id` | Find by `id` and `userId`, or `404` |
| `PATCH /api/contacts/:id` | Find by `id` and `userId`, or `404`; then update with only the keys sent, using the same scope. No write if no recognised keys were sent. |
| `DELETE /api/contacts/:id` | `deleteMany` by `id` and `userId`; `404` if the count is 0, else `204` |

IDs are accepted in upper or lower case, because Swift writes UUIDs in uppercase.

Invalid JSON returns `400 VALIDATION_ERROR` with empty `fields`, matching the auth routes.

## Phase 3 — Web screens

- **`lib/api.ts`** calls the API at `NEXTAUTH_URL` with `cache: 'no-store'`. It redirects to `/login` on `401`, returns validation errors to the caller, and throws on unexpected statuses.
- **Server actions** turn form data into the API body (empty inputs become `null`), then redirect to the list on success. On a validation error or a failed request they return the submitted values with the errors, so nothing typed is lost.
- **`ContactForm`** uses native date inputs and a priority select with a "None" option. With JavaScript it calls the server action directly, so a failed request or ended session shows a message and keeps the form. Without JavaScript, `useActionState` handles the submit.
- **Binding the contact ID** happens in the pages, never inside `ContactForm`: binding during render makes React loop forever on the server for submits without JavaScript. Jest cannot reproduce this, so check it with a real no-JavaScript submit.
- **Large notes**: the server action limit is raised from 1 MB to 5 MB. Larger notes can only be saved through the API.
- **List page** treats an invalid `?page=` as page 1. A page beyond the last redirects to the last page.

- **Session renewal**: the list preloads many links, so an expired session can arrive on several requests at once. `lib/auth.ts` shares one refresh-token rotation between them for 30 seconds. This is held in memory, so it does not reach across multiple server instances; revisit it when choosing a host.

## Phase 4 — Validation

- Jest, type check, lint and build all pass.
- Contract check of all five endpoints over HTTP, including a second user who must get `404`.
- W1–W9 in a real browser, with a local throwaway database.

## Risks

| Risk | Mitigation |
|------|------------|
| Migration reaches Neon by accident | Local overrides, plus owner approval before `migrate deploy` |
| Dates shift by a day in some timezones | Strings only outside Prisma; W3 runs in a timezone behind UTC |
| PATCH confuses missing and `null` | Dedicated tests for both |
| One user reaches another's contacts | Every query scoped by `userId`; two-user tests on each `:id` endpoint |
