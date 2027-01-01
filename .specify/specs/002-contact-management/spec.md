---
id: web-002-contact-management
status: draft
created: 2026-12-31
---

# Web Platform Overlay — Contact Management

**Shared spec**: `specs/specs/002-contact-management/`
**Platform**: Next.js 16 App Router + NextAuth.js + Prisma + PostgreSQL
**Overlay type**: HOW — does not duplicate or supersede the shared spec's WHAT

## Overview

This overlay defines how the shared Contact Management spec is implemented on `networking-web`: the REST endpoints used by every client, and the web screens for listing, adding, editing and deleting contacts. The shared spec stays authoritative for requirements (FR-001–FR-015), the API contract and the data model.

## Implementation Decisions

### 1. How the web UI reaches the API

The contract requires `Authorization: Bearer` on every contacts request, and the web constitution keeps tokens in httpOnly cookies. Browser code therefore never calls `/api/contacts` directly:

- Server components (reads) and server actions (mutations) call the REST API through one server-only helper, `lib/api.ts`.
- The helper reads the access token from the NextAuth cookie with `getToken()` and adds the `Authorization` and `X-Sync-Version: 1` headers.
- An API `401` redirects to `/login`.

`proxy.ts` already covers `/dashboard/:path*`, including server actions posted to those pages, so an expired access token is refreshed before the helper runs.

**Cost**: one extra local HTTP hop per page or action.

**Alternatives considered**:
- *Server code calls Prisma or a shared service directly*: faster and simpler, but breaks "all data access MUST go through the RESTful API" (shared Principle V).
- *Endpoints also accept the session cookie*: lets the browser call them directly, but changes the shared auth contract and moves token refresh into client code.

### 2. Screens and routes

Contacts live under `/dashboard`, which is already protected and is where login lands. No auth or proxy changes are needed.

| Route | Purpose |
|-------|---------|
| `/dashboard` | Contact list, 20 per page, newest first, with "Add contact", Previous/Next and Sign out. Replaces the placeholder. |
| `/dashboard/contacts/new` | Add form |
| `/dashboard/contacts/[id]` | View and edit form in one, plus Delete |
| `/` | Redirects to `/dashboard`. Replaces the create-next-app page. |

- **List row**: name, company and role, priority, follow-up date. The name links to the contact.
- **Form**: `name` is first, focused and the only required field. One form component serves add and edit.
- **Delete**: asks for confirmation, because deletion is permanent. The constitution's ban on confirmation dialogs applies to saving, not deleting.
- **Out of scope**: search, filters, configurable sort, bulk actions, overdue follow-up highlighting.

### 3. Data handling

- **Dates** are stored as PostgreSQL `date` and handled as `YYYY-MM-DD` strings everywhere outside Prisma. They are never formatted through a local-timezone `Date`, which could shift them by a day.
- **PATCH**: an absent key leaves the field unchanged and `null` clears it. The edit form sends every field, with empty inputs sent as `null`.
- **Ownership**: every query filters on both `id` and `userId`. Writes are scoped too, not only the lookup before them, so a contact deleted in between returns `404`.
- **List order**: `createdAt DESC`, then `id DESC`, so paging stays stable when timestamps match.

### 4. Shared-spec gaps

The shared spec leaves these open. They are not web-specific, so the constitution requires backporting them to `networking-specs` before implementation:

| Gap | Proposed rule |
|-----|---------------|
| Malformed contact ID: the spec allows 400 or 404 | `404 NOT_FOUND` |
| `pagination.page_size`: the data model says "contacts returned on this page", the contract example shows the requested size | Always the requested size |
| Optional text field that is empty after trimming | Stored as `null` |
| PATCH with no recognised fields | `200` with the contact unchanged; `updated_at` does not change |
| Unknown keys in a request body | Ignored |

### 5. Deferred to later features

- `If-Match`, `409 CONFLICT` and Socket.io broadcasts belong to `004-cross-device-sync`.
- The interaction log on the contact page belongs to `003-interaction-log`.

## Web Acceptance Scenarios

These add to the shared scenarios, which are verified through the API.

- **W1 — Empty list**: a new user opening `/dashboard` sees a message and an "Add contact" link.
- **W2 — Quick add**: entering only a name and saving returns to the list, with the new contact first.
- **W3 — Full add**: every field entered appears unchanged on the contact page, including both dates in a timezone behind UTC.
- **W4 — Invalid input**: saving without a name shows an error on that field and keeps everything else typed.
- **W5 — Edit and clear**: changing one field and clearing the follow-up date saves both and leaves the rest unchanged.
- **W6 — Delete**: cancelling keeps the contact; confirming removes it and returns to the list.
- **W7 — Paging**: with 21 contacts, page 2 shows one contact and Previous returns to page 1. An invalid or too-high `?page=` shows a usable page, not an error.
- **W8 — Not found**: an unknown ID, or another user's contact, shows a not-found page.
- **W9 — Expired access token**: opening the list and saving a contact both work after the access token expires, without logging in again.

## Constitution Check

| Principle | Verdict | Notes |
|-----------|---------|-------|
| I. Speed of Capture First | ✅ PASS | Only `name` is required; single-step form; no dialog on save |
| II. Offline-First on Mobile | ✅ PASS | Web is online-first; the API has no web-specific behaviour |
| III. Real-Time Cross-Device Sync | ⚠️ NOTE | Broadcast deferred to `004`, as in the shared plan |
| IV. Simplicity Over Features | ✅ PASS | No search, filters or sort options |
| V. API-Driven Data Model | ✅ PASS | All web reads and writes use the shared REST endpoints |
| Web: httpOnly cookies only | ✅ PASS | The access token is read on the server only |
| Web: NextAuth.js exclusively | ✅ PASS | Session handling unchanged. Bearer checks reuse `verifyAccessToken()`, which the shared contract requires. |
| Web: Prisma only | ✅ PASS | No raw SQL |
| Web: server components default | ✅ PASS | `ContactForm` and `DeleteContactButton` are the only new client components |
