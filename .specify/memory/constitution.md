<!--
Sync Impact Report
==================
Version change: 1.0.0 → 1.1.0
Framework constraint moved from Next.js 14 to Next.js 16 App Router (with React 19).
Reason: Next.js 14 no longer receives fixes for published security advisories.
Shared constitution unaffected: it does not name a web framework.

Previous: (new) → 1.0.0
Initial web-platform constitution derived from shared constitution v1.1.0.

Sections added:
  - Inherited Principles: explicit re-statement that all five shared principles apply
  - Web-Platform Technical Constraints: stack, rendering, auth, storage, DB, styling, testing rules
  - Web-Platform Development Workflow: spec-submodule guard, server-component default, test gates
  - Governance: amendment procedure mirroring shared constitution

Deferred items:
  - None.
-->

# Networking Contact Manager — Web Platform Constitution

> **Inherits from**: `specs/.specify/memory/constitution.md` v1.1.0
> All five core principles and all shared technical constraints defined there apply in full
> to this platform. This file extends — never overrides — the shared constitution.
> When the two documents conflict, the shared constitution wins unless an amendment is
> ratified in both files simultaneously.

## Inherited Core Principles (summary — see shared constitution for full text)

| # | Principle | Non-negotiable rule most relevant to the web |
|---|-----------|----------------------------------------------|
| I | Speed of Capture First | Capture form saves on submit; no spinners block the save path |
| II | Offline-First on Mobile | Web is online-first; offline parity is not required on web |
| III | Real-Time Cross-Device Sync | Web client MUST apply Socket.io events without a full page reload |
| IV | Simplicity Over Features | No multi-user, no social login, no AI suggestions, no import/export |
| V | API-Driven Data Model | All mutations go through the REST API; WebSocket is delivery-only |

## Web-Platform Technical Constraints

### Tech Stack (locked — no substitutions without constitution amendment)

- **Framework**: Next.js 16 App Router (React 19)
- **Language**: TypeScript — `strict: true` enforced via `tsconfig.json`; no `any` unless justified in the plan's Complexity Tracking table
- **ORM**: Prisma — all database access MUST go through Prisma; raw SQL is prohibited unless justified in the plan's Complexity Tracking table
- **Database**: PostgreSQL (shared with the API server per shared constitution)
- **Auth**: NextAuth.js — no custom auth middleware; no alternative auth libraries
- **Styling**: Tailwind CSS — no CSS Modules, styled-components, or inline `style=` props except for dynamic values that Tailwind utility classes cannot express
- **Testing**: Jest + React Testing Library

### Rendering Model

- All pages and layouts are **server components by default**.
- A file MUST be marked `"use client"` only when it requires browser APIs, event handlers, or React hooks that cannot run on the server.
- Every `"use client"` boundary MUST include a single-line comment immediately above the directive explaining why the server component model is insufficient. Example:
  ```tsx
  // Requires useState for controlled input and onChange handlers
  "use client";
  ```

### Authentication & Session Storage

- Authentication MUST be handled exclusively by NextAuth.js.
- JWT access tokens and refresh tokens MUST be stored in **httpOnly cookies** only.
- Device identity UUIDs MUST be stored in **httpOnly cookies** only.
- `localStorage`, `sessionStorage`, and any in-memory client-side token cache are **prohibited** for auth or session data.
- No custom JWT signing, verification, or middleware — delegate entirely to NextAuth.js session management.

### Database Access

- All queries and mutations MUST use the Prisma client.
- Raw SQL (`$queryRaw`, `$executeRaw`) is prohibited unless the plan's Complexity Tracking table documents: (a) why Prisma cannot express the query, and (b) the injection-safety measures applied.
- Schema changes MUST be delivered as Prisma migrations (`prisma migrate dev`) — no ad-hoc `ALTER TABLE` statements.

### Styling

- Tailwind CSS utility classes are the only permitted styling mechanism.
- CSS Modules, styled-components, Emotion, and similar CSS-in-JS libraries are prohibited.
- Inline `style=` props are permitted **only** for values that are computed at runtime and cannot be expressed as Tailwind classes (e.g., a pixel-exact dynamic width derived from a measurement). Such uses MUST be minimal and noted in code comments.

### Testing Requirements

- Every Next.js API route (`app/api/**/route.ts`) MUST have a Jest test file that covers:
  1. The **happy path** — valid request, expected 2xx response and body shape.
  2. The **401 auth failure** — unauthenticated request returns `401 Unauthorized`.
- React Testing Library tests are required for any client component that contains non-trivial interaction logic (form submission, conditional rendering based on state).
- Test files live adjacent to the code they test (`*.test.ts` / `*.test.tsx`).

### Submodule Guard

- The `specs/` directory is a **read-only git submodule** pointing to `networking-specs`.
- SpecKit commands and all automated tooling MUST NOT write to any path under `specs/`.
- Platform-clarification decisions that are not web-specific MUST be backported to the shared spec (in the `networking-specs` repo) before implementation begins — per shared constitution Development Workflow rule.

## Web-Platform Development Workflow

1. The shared constitution's feature dependency order applies: auth → contacts → interaction log → sync.
2. Before creating any `"use client"` component, confirm the server component model is genuinely insufficient — not merely inconvenient.
3. API route tests (happy path + 401) MUST be written and passing before a route is merged.
4. `strict: true` TypeScript must pass with zero errors before any PR is merged.
5. Prisma migrations MUST be committed alongside the schema and application code that require them — no schema-application splits across separate commits.
6. The `specs/` submodule pointer MUST NOT be advanced from within this repo; updates to shared specs are managed in the `networking-specs` repo.

## Governance

This web-platform constitution supersedes all informal practices specific to the web client.
When a decision conflicts with a principle here or in the shared constitution, the principle wins
unless an amendment is ratified.

**Amendment procedure**:
1. Identify the constraint being changed and explain the motivation.
2. If the change also affects the shared constitution, amend `specs/.specify/memory/constitution.md` first (via the `networking-specs` repo), then update this file.
3. Increment the version number per the policy below.
4. Include a Sync Impact Report header block (see top of this file for format).

**Versioning policy**:
- MAJOR — a constraint removed, renamed, or its prohibition materially weakened.
- MINOR — new mandatory constraint or tech stack addition.
- PATCH — wording clarification, typo fix, rationale expansion without semantic change.

**Compliance**: Every plan review and spec review for the web platform MUST include a
Constitution Check section verifying no principle (shared or web-specific) is violated.
Any violation MUST be justified in the Complexity Tracking table of the plan.

**Version**: 1.1.0 | **Ratified**: 2026-06-09 | **Last Amended**: 2026-12-31
