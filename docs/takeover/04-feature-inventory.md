# Phase 4 — Feature Inventory

**Status scale:** Not Started · Planned · Partially Implemented · Implemented · Tested · Production Ready.
**Completion %** is measured against the feature's first-release acceptance criteria (Iterations 1–3) or, for later features, against its own requirement. Preview implementations that will be replaced by server-backed versions count for little, because the acceptance criteria require persistence and authorization.
**Production readiness** is "No" for every feature: production authentication is disabled in code, and owners, jurisdiction, consent and content licensing are unresolved.

## Summary

| Area | Features | Not Started | Planned | Partially Implemented | Implemented / Tested (preview or internal only) |
|---|---:|---:|---:|---:|---:|
| Platform & ops | 6 | 1 | 0 | 2 | 3 |
| Identity & access | 8 | 0 | 3 | 2 | 3 |
| Content | 7 | 0 | 4 | 2 | 1 |
| Test delivery (server) | 5 | 0 | 5 | 0 | 0 |
| Practice previews | 3 | 0 | 0 | 0 | 3 |
| Learning & engagement | 9 | 0 | 8 | 1 | 0 |
| Offline/mobile | 4 | 0 | 2 | 2 | 0 |
| **Total** | **42** | **1** | **22** | **9** | **10** |

None of the 42 features is Production Ready. The core student loop (sign in → take a server test → see a saved result) has no implemented step that a client can reach.

## Catalog

### Platform and operations

| ID | Feature | Description | Module | Business purpose | Status | % | Dependencies | Related files | Testing | Prod-ready |
|---|---|---|---|---|---|---:|---|---|---|---|
| F-01 | API runtime and health | Nest bootstrap, `/api/v1`, liveness, PostgreSQL readiness, safe error envelope, generated OpenAPI | Platform | Operable service foundation | Tested | 90 | PostgreSQL | `apps/api/src/main.ts`, `src/platform/*` | Unit `test/api.test.mjs`, `test-db/api-readiness.test.mjs` | No (no TLS, metrics, deployment) |
| F-02 | Local dev environment | Docker Compose Postgres, Redis, API | Platform | Developer onboarding | Tested | 90 | Docker | `compose.yaml`, `.env.example`, `apps/api/Dockerfile` | Manual per README | N/A |
| F-03 | CI pipeline | Routed CI with API, web, mobile, DB, doc, secret-scan checks | DevOps | Quality gate on every PR | Partially Implemented | 70 | Runners, repo variables | `.github/workflows/*`, `.github/actions/*`, `scripts/*` | Python unit tests for routing/gate | No (no SAST, licence, branch protection evidence) |
| F-04 | Android preview APK | Debug-signed bundled APK artifact | DevOps | Internal device testing | Implemented | 100 | Android SDK runner | `.github/workflows/build-apk.yml`, `apps/mobile/scripts/build-preview-apk.ps1` | Workflow run | No (debug signing) |
| F-05 | Observability | Metrics, traces, alerts, log shipping | Platform | Operate in production | Partially Implemented | 10 | Hosting choice | `http-exception.filter.ts` (correlation ID) | None | No |
| F-06 | Deployment (staging/prod) | Build-once promote, approvals | DevOps | Release to users | Not Started | 0 | Hosting, owners | — | — | No |

### Identity and access (REQ-001, REQ-008)

| ID | Feature | Description | Module | Business purpose | Status | % | Dependencies | Related files | Testing | Prod-ready |
|---|---|---|---|---|---|---:|---|---|---|---|
| F-10 | Pending registration | Email-only pending account + verification challenge | Identity | Account creation | Tested (internal) | 40 | Email adapter, endpoint, rate limits | `src/features/identity/registration.ts` | `test/registration.test.mjs`, `test-db/email-verification.test.mjs` | No |
| F-11 | Email verification and activation | Single-use hashed token; holder sets name/password; assigns `student` | Identity | Prove ownership, prevent pre-hijack | Endpoints for development (#50) | 75 | Production email provider, E0-1 review | `src/features/identity/email-verification.ts`, migration `0004` | `test/email-verification.test.mjs`, DB tests | No |
| F-12 | Password hashing and authentication | scrypt hashing, dummy-hash timing protection | Identity | Secure sign-in | Tested (internal) | 50 | Login endpoint, rate limits | `src/features/identity/password.ts`, `password-authentication.ts` | `test/identity.test.mjs`, `test/password-authentication.test.mjs` | No |
| F-13 | Session creation | Atomic session with hashed refresh token | Identity | Keep users signed in | Partially Implemented | 30 | Access tokens, refresh, revoke | `password-authentication.ts`, migration `0002` | `test/session-creation.test.mjs`, DB tests | No |
| F-14 | Refresh rotation, logout, session list/revoke | Rotate, detect replay, revoke family, list own sessions | Identity | Device control (US-01) | Planned | 0 | F-13 | Schema has `family_id`, `revoked_at` | — | No |
| F-15 | Password reset | Enumeration-resistant reset with single-use tokens | Identity | Account recovery | Planned | 0 | Email adapter | — | — | No |
| F-16 | RBAC and scoped grants | Roles, permissions, scoped user roles; exam-scoped author check | Authorization | Least privilege | Partially Implemented | 30 | Auth guard, seeds, admin UI | Migration `0002`, `src/features/question-bank/question-author-access.ts` | `test-db/question-drafts.test.mjs` | No |
| F-17 | Audit log, RLS, DB-role separation | Privileged-action audit; row isolation | Security | Compliance, forensics | Planned | 0 | F-16 | — | — | No |

### Exam and question content (REQ-002)

| ID | Feature | Description | Module | Business purpose | Status | % | Dependencies | Related files | Testing | Prod-ready |
|---|---|---|---|---|---|---:|---|---|---|---|
| F-20 | Exam catalog schema | Exam, version, curriculum node tree; published immutability | Exam catalog | Data-driven exams | Partially Implemented | 35 | Admin API, capability registry | Migration `0001` | `test-db/exam-catalog.test.mjs` | No |
| F-21 | Single-choice question drafts | Validation, transactional storage, revision-checked edits | Question bank | Author content | Tested (internal) | 40 | Auth, admin API | `src/features/question-bank/*`, migration `0003` | `test/single-choice.test.mjs`, `test/question-drafts.test.mjs`, DB tests | No |
| F-22 | Other question types | Multi-correct, assertion-reason, numerical (server) | Question bank | NEET coverage | Planned | 0 | Capability registry | Web preview only | — | No |
| F-23 | Review and publication | Independent review, immutable published versions, separation of duties | Question bank | Content quality | Planned | 0 | F-21, F-17 | — | — | No |
| F-24 | Question import (CSV/Excel/JSON) | Validated, atomic, audited imports with row errors | Question bank | Bulk content load | Planned | 0 | Import schema approval | — | — | No |
| F-25 | Taxonomy, rights, provenance | Subject/topic/chapter mapping; licence and source | Question bank | Licensing, analytics | Partially Implemented | 10 | Content licensing policy | `exam_node` schema; mobile `importing/commit.ts` rights flags | Mobile unit | No |
| F-26 | PYQ (previous-year questions) | Year/subject/topic filters with provenance | Question bank | Iteration 3 | Planned | 0 | F-25 | — | — | No |

### Server test delivery (REQ-003)

| ID | Feature | Description | Status | % | Dependencies |
|---|---|---|---|---:|---|
| F-30 | Test generation (full mock, subject) | Deterministic snapshot from template | Planned | 0 | Published content, auth |
| F-31 | Attempt lifecycle | Start/resume, save responses with idempotency, server deadline | Planned | 0 | F-30 |
| F-32 | Deterministic scoring | Versioned scoring from stored snapshots | Planned | 0 | F-31 |
| F-33 | Results and review | Score, breakdown, policy-gated answers/explanations | Planned | 0 | F-32 |
| F-34 | Wrong-question and revision modes | Retry incorrect/skipped from history | Planned | 0 | F-33; AC to write |

Module: Test delivery / Attempts. Related files: none yet (`docs/02` §9.2 contract). Testing: none. Production-ready: No.

### Practice previews (synthetic, unofficial)

| ID | Feature | Description | Module | Business purpose | Status | % (preview) | Related files | Testing | Prod-ready |
|---|---|---|---|---|---|---:|---|---|---|
| F-40 | Web sample practice | Four question types, palette, review marks, countdown/auto-submit, bookmarks, breakdowns, explanations, retries, notes | Web | Demonstrate UX, validate interaction design | Tested | 100 | `apps/web/src/app/practice/*` | `practice-model.test.mjs`, `practice-timer.test.mjs` | No — in-memory, synthetic |
| F-41 | Web dashboard and preview status | In-session metrics; "what you can use today" page | Web | Orientation | Tested | 100 | `apps/web/src/app/page.tsx`, `WorkspaceMetrics.tsx`, `preview/*`, `preview-*.ts` | `preview-*.test.mjs` | No |
| F-42 | Mobile standalone practice | Encrypted local DB, eligibility/opt-in, scoring, attempt history | Mobile | Offline practice without server (REQ-006 AC-4/6) | Tested (unit) | 60 | `apps/mobile/src/practice/*`, `storage/*` | 30 unit tests | No — device encryption/restart unverified |

### Learning and engagement (REQ-004, REQ-005, REQ-006, REQ-007)

| ID | Feature | Iteration | Status | % | Notes |
|---|---|---|---|---:|---|
| F-50 | Persistent dashboard statistics | 1 | Partially Implemented | 5 | In-memory preview only |
| F-51 | Subject/topic analysis (account-backed) | 2 | Planned | 0 | Preview logic exists in `practice-model.ts` |
| F-52 | Persistent bookmarks and notes | 2–3 | Planned | 0 | Preview in tab memory |
| F-53 | Trends and readiness | 4 | Planned | 0 | `docs/05` §20, §22 |
| F-54 | AI tutor | 5 | Planned | 0 | Provider not selected |
| F-55 | Adaptive and non-repeat tests | 6 | Planned | 0 | `docs/05` §23 |
| F-56 | Question-quality analytics | 8 | Planned | 0 | `docs/05` §24 |
| F-57 | Notifications and reminders | 9 | Planned | 0 | |
| F-58 | Leaderboards and gamification | 9 | Planned | 0 | AC to write; privacy rules needed |

### Offline and mobile (REQ-006)

| ID | Feature | Status | % | Notes |
|---|---|---|---:|---|
| F-60 | Reviewed import safeguards (mobile) | Partially Implemented | 40 | `importing/commit.ts`: rights/review confirmation, atomic save, original deletion handling; no UI |
| F-61 | Licensed source collection | Partially Implemented | 10 | Eligibility policy only; no collection (REQ-006 AC-6 deferred) |
| F-62 | Encrypted cloud-drive backup | Planned | 0 | REQ-006 AC-5 |
| F-63 | Server offline packs and sync | Planned | 0 | Iteration 7; `docs/06` §25 |

### Future (REQ-010)

Forum and doubt resolution, parent/mentor dashboards, institute portal, multi-tenant schools, spaced repetition, AI study planner — all **Not Started**, outside first-release scope.
