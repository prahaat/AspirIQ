# AspirIQ Handover Document

**Live document.** This is the single starting point for any person or AI taking over AspirIQ. Last updated 2026-12-12 (Sprint 1 in progress; takeover docs merged in #42). Update it whenever the next steps, risks or guidance below change.

## 1. Read in this order (about 30 minutes)

1. [`PROJECT_OVERVIEW.md`](PROJECT_OVERVIEW.md): what the product is and what works.
2. [`PROJECT_STATUS_REPORT.md`](PROJECT_STATUS_REPORT.md): current status, health and blockers.
3. [`SESSION_HANDOVER_REPORT.md`](SESSION_HANDOVER_REPORT.md): what the last session did and left open.
4. [`ARCHITECTURE.md`](ARCHITECTURE.md), then [`SYSTEM_DESIGN.md`](SYSTEM_DESIGN.md) and [`DATABASE_DESIGN.md`](DATABASE_DESIGN.md): how it is built.
5. [`BACKLOG.md`](BACKLOG.md) and [`ROADMAP.md`](ROADMAP.md): what to do next.
6. [`CONTRIBUTING.md`](CONTRIBUTING.md): the rules for every change, including mandatory document synchronisation.
7. [`docs/context.md`](docs/context.md): the original AI's handover notes, owners and obligations. Its detailed guidance on the identity services is still accurate.

## 2. State in one paragraph

Foundation stage. The API has health endpoints plus internal, well-tested services for registration, email verification, password authentication, session creation and single-choice question drafts. None of these is reachable over HTTP yet, and they are not wired into Nest dependency injection. The PostgreSQL schema covers the exam catalog, identity/RBAC, drafts and verification. Web and mobile are local previews with synthetic questions and do not call the API. CI is thorough. Nothing is deployed, and production authentication is blocked in code. Overall health was 4.4/10 at the audit ([report](docs/takeover/07-health-assessment.md)).

## 3. Where to start

**Engineering:** Sprint 1 in [`PROJECT_STATUS_REPORT.md`](PROJECT_STATUS_REPORT.md#recommended-next-sprint). TD-1 is done (ADR 0005, #45). TD-2 (Nest composition root with one shared pool) and TD-3 (validated configuration) are done (#46). TD-6/TD-7 (pinning) are done (#47). OBS-1/OBS-3 (request logging and error codes) are done (#48). ID-1 (registration and verification) is done for development behind `AUTH_ENABLED` with placeholder limits (#50). ID-2 (sign-in, `/auth/me`) is done for development (#52). ID-3 (refresh rotation, logout, session list) is done for development (#54). CT-1 (exam and curriculum configuration, public catalog) is done for development (#55, merged). AZ-1 (append-only audit trail) is done for development (#56, merged). CT-2 (question drafts API with topic mapping) is done for development (#57, merged). CT-3 (review, separation of duties, publication, retirement) is done for development (#59, merged). TS-1 (test templates and generation) is done for development (#60, merged). TS-2 (attempts, saved answers, server deadline) is done for development with placeholder timing rules (#61, merged). TS-3 (submit, scoring, review) is done for development with placeholder rounding and review rules (#62). Next: TS-4 (web uses the API: sign-in pages and the real test player); ID-4 (password reset) whenever the owner wants it; CI-3 waits on owner approval; E0-1 review and E0-4 values are needed before production.

**People (in parallel):** backlog epic E0. Assign owners, decide the jurisdiction and minors' consent rules, set the content licensing and auth policy values, and choose hosting. These gate any real-user launch.

## 4. Things that will surprise you

- **API features live in `src/features/<feature>/`** with a `feature.md` each (ADR 0005). Read the feature's `feature.md` before changing it.
- **Services take a `pg.Pool` in their constructor** and are not Nest providers. Only `HealthController` is registered.
- **Roles are seeded but never granted.** Migrations seed `student`, the exam roles (0007) and the question roles `question_author`, `question_reviewer`, `question_publisher` (0009, 0010). Exam and question grants are given by SQL until AZ-2; question grants must use `scope_type='exam'`.
- **`actorId` parameters must never come from request input.** They are placeholders for a future authentication layer.
- **Raw tokens returned by services** (verification, refresh) are only for a trusted delivery adapter or a secure cookie/storage. Never log them or put them in a response body without a reviewed design.
- **API unit tests run against `dist/`**, so build first.
- **DB tests refuse** any database not named `aspiriq_test_*`.
- **Mobile offline practice does not run in Expo Go**, because it needs SQLCipher.
- **Preview scoring rules** (web and mobile) are not exam policy. Server scoring must be designed as registered capabilities (TS-3).
- **Cloud AI sessions may not be able to push** to this repository if the Claude GitHub App is not installed. Pushing from the owner's machine works.
- **CI routes to self-hosted runners** on the owner's PC when GitHub-hosted runners are unavailable; see [`docs/pipeline/runners.md`](docs/pipeline/runners.md).

## 5. Owners and access

| Role | Person | State |
|---|---|---|
| Technical Owner | Prabeesh (GitHub `prahaat`) | Nominated; verification pending |
| Backup Owner | — | Unassigned (must be a distinct person) |
| Product Owner | — | Unassigned |
| Security/Privacy Owner | — | Unassigned |
| Production approver (pipeline) | `prahaat` | Configured in pipeline settings |

## 6. Rules that must not be broken

No real student data or real users before E0 is complete. No production deployment without a target, owners and approval. No feature without its acceptance criteria and a test-map update. No change without the document synchronisation in [`CONTRIBUTING.md`](CONTRIBUTING.md#4-mandatory-document-synchronisation). Finish every session by writing [`SESSION_HANDOVER_REPORT.md`](SESSION_HANDOVER_REPORT.md).
