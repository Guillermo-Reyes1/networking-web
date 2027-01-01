---
description: "Task list for Web Platform Overlay — Contact Management"
---

# Tasks: Web Platform Overlay — Contact Management

**Input**: [spec.md](spec.md), [plan.md](plan.md) and the shared `specs/specs/002-contact-management/` documents

**[P]**: can run in parallel with other [P] tasks in the same phase. **[US1–US4]**: shared user story (create, retrieve, update, delete). Tick each task when it is done.

## Phase 0: Prerequisites

- [x] T001 Owner approves this plan, including the API access approach (spec decision 1) and the gap rules (spec decision 4)
- [x] T002 Backport the approved gap rules in the `networking-specs` repo. Do not write to `specs/` or move its pointer from this repo (web constitution, workflow rule 6)
- [x] T003 Merge `fix/auth-follow-ups` into `main` and update this branch

## Phase 1: Database

- [x] T004 Add `Priority`, `Contact` and `User.contacts` to `prisma/schema.prisma`
- [x] T005 Create the `add_contacts` migration against a local database; confirm the SQL only adds the new enum, table, indexes and foreign key

## Phase 2: API foundation

- [x] T006 [P] `lib/api-request.ts` with tests: missing version, missing token, invalid token, valid token (FR-013, FR-014)
- [x] T007 [P] `lib/contacts.ts` with tests: trimming, length limits, impossible dates such as 2026-02-30, priority values, missing versus `null`, serialized shape (FR-003, FR-011, FR-012, FR-015)

## Phase 3: API endpoints

Each route has tests for the happy path, `401` and the errors listed.

- [x] T008 [US1] `POST /api/contacts`: name only, all fields, missing or blank name, invalid JSON (FR-001–FR-003)
- [x] T009 [US2] `GET /api/contacts`: defaults, limits, invalid parameters, empty list, page beyond the last (FR-004)
- [x] T010 [P] [US2] `GET /api/contacts/:id`: unknown, malformed and another user's ID return `404` (FR-005, FR-006)
- [x] T011 [P] [US3] `PATCH /api/contacts/:id`: partial update, clearing with `null`, empty body, `404` cases (FR-007, FR-008, FR-015)
- [x] T012 [P] [US4] `DELETE /api/contacts/:id`: `204`, `404` cases, gone afterwards (FR-009, FR-010)
- [x] T013 Check all five endpoints against the contract over HTTP with two users and a local database

**Checkpoint**: the API is complete and usable by iOS. No UI work starts before this passes.

## Phase 4: Web screens

- [x] T014 `lib/api.ts` with tests: headers sent, `401` redirect, validation errors returned, unexpected status throws
- [x] T015 `app/dashboard/contacts/actions.ts` with tests: form data mapping, field errors with submitted values kept, redirect on success
- [x] T016 [US2] Contact list on `/dashboard`: empty state, paging, Sign out kept (W1, W7)
- [x] T017 [US1] `ContactForm` with tests, and `/dashboard/contacts/new` (W2–W4)
- [x] T018 [US3] `/dashboard/contacts/[id]` with edit form and not-found page (W5, W8)
- [x] T019 [US4] `DeleteContactButton` with tests: cancel and confirm (W6)
- [x] T020 [P] Redirect `/` to `/dashboard`; replace the "Create Next App" title and description

## Phase 5: Validation and release

- [x] T021 Jest, type check, lint and build pass
- [x] T022 Run W1–W9 in a real browser against a local database; check narrow screens
- [x] T023 Owner approves; apply the migration to Neon with `prisma migrate deploy`
- [x] T024 Open the pull request

## Order

Phase 0 → 1 → 2 → 3 → 4 → 5. In Phase 3, T008 and T009 share `route.ts`, and T010–T012 share `[id]/route.ts`; [P] there means the logic is independent, not the file. In Phase 4, T014 and T015 come before the screens.
