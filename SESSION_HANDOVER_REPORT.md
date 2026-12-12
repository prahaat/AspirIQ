# Session Handover Report

**Session:** 2026-12-12, Sprint 1 (Claude, requested by Prabhi)
**PRs:** #45, #46, #47, #48 merged (TD-1, TD-2, TD-3, TD-6, TD-7, OBS-1, OBS-3). #49 (docs: record those merges) open. #50 (`feat/id1-registration`, ID-1) open; it contains #49's commit.
**Overwrite this file at the end of every session.**

## Session Summary

### Completed Tasks
- **TD-1** (#45): API features under `src/features/` with a `feature.md` each (ADR 0005, Proposed).
- **TD-2/TD-3** (#46): Nest composition root, one shared `pg.Pool`, validated config.
- **TD-6/TD-7** (#47): exact web dev dependency versions; API Node and Compose Redis images pinned by digest.
- **OBS-1/OBS-3** (#48): JSON request logs with `X-Request-Id`; status-based error codes and `ApiError`.
- **ID-1** (#50, development only): `POST /auth/register` and `POST /auth/verify-email` behind `AUTH_ENABLED`; enumeration-safe 202 with background work; Redis rate limits per IP and per address that fail closed; `EmailSender` port with a file-based dev mailbox; placeholder auth policy in config; migration `0005` seeds `student`; draft threat model in `docs/security/registration-threat-model.md`.

## Files Modified (ID-1, #50)
- **Created:** `apps/api/src/features/identity/{auth.controller,public-registration}.ts`, `src/platform/{rate-limiter,email-sender}.ts`, `migrations/0005_seed_student_role.sql`, `test/auth.test.mjs`, `test-db/auth-registration.test.mjs`, `docs/security/registration-threat-model.md`.
- **Modified:** `src/platform/{config,platform.module,app.module,http-exception.filter}.ts`, `src/main.ts`, `src/features/identity/identity.module.ts`, `package.json` and lockfile (`@redis/client` 6.4.0), `test/{api,config}.test.mjs`, `test-db/email-verification.test.mjs` (uses the seeded role), `compose.yaml`, `.gitignore`.

## Documents Updated
`README.md`, `PROJECT_OVERVIEW.md`, `ARCHITECTURE.md`, `SYSTEM_DESIGN.md`, `DATABASE_DESIGN.md`, `API_DOCUMENTATION.md`, `docs/api/v1.md`, `SETUP_GUIDE.md` (env table, local registration walkthrough), `SECURITY_GUIDE.md`, `STACK.md`, `BACKLOG.md`, `RISK_REGISTER.md`, `CHANGELOG.md`, `PROJECT_STATUS_REPORT.md`, `HANDOVER_DOCUMENT.md`, `docs/context.md`, `docs/01-product-and-requirements.md`, `docs/requirements/REQ-001`, `docs/testing/test-map.md`, `docs/takeover/04` and `06`, identity `feature.md`, this report.

## Features Completed
Registration and email verification for local development. Not usable by real users: production auth stays disabled and there is no web sign-up page or sign-in.

## Backlog Changes
- **Closed:** TD-1, TD-2, TD-3, TD-6, TD-7, OBS-1, OBS-3; ID-1 done for development.
- **Added as ID-1 follow-ups:** production email adapter, existing-account notice, reissue revocation decision, `trust proxy` for hosting, web sign-up/verify pages.

## Technical Debt
- **Closed:** DEBT-1, DEBT-2, DEBT-3, DEBT-6.
- **Open:** DEBT-5 900-line UI components; DEBT-7 preview scoring logic in clients only.

## Risks Identified
R-5 partly mitigated (registration limits). New residual risks are in the threat model: fixed-window bursts, IP limits behind a proxy, dev mailbox holds raw tokens (dev only).

## Pending Work
- Merge #49 and #50.
- CI-3 branch protection: waiting on owner approval.
- E0-1 security review of the threat model; E0-4 policy values (lifetimes, limits, email provider).

## Recommended Next Task
**ID-2 sign-in** (`POST /auth/login`) with per-account and per-IP limits and a scrypt concurrency cap, reusing the rate limiter and `PasswordAuthentication`; then ID-3 sessions (refresh rotation).

## Current Project State
Foundation stage; health 4.4/10 at audit. Sprint 1 platform work is on `main`. Registration works locally behind a flag. Web and mobile are synthetic previews.

## Build Status
API build, lint and format pass on #50.

## Test Status
API 76/76 unit tests (96.9% line coverage), 31/31 DB tests on PostgreSQL 16 from a fresh migrate. Limiter checked against Redis 7.0; a manual end-to-end run (register → dev mailbox → verify → token reuse rejected) passed with no tokens in logs.

## Deployment Status
Not deployed; no target; not authorised.

## Known Issues
- Expo's `expo install --check` can turn mobile CI red when Expo ships patches (non-blocking proposal awaits the owner).
- The APK workflow's latest main run failed at the runner's Maven Central connectivity check (environment, not code).
- Mobile `npm audit` moderate findings in the Expo chain (accepted, CI-5).
- Merged branches are not auto-deleted; retarget stacked PRs to `main` after each merge.

## Important Architectural Notes
- PostgreSQL is the source of truth. Published exam content is immutable via triggers; corrections create new versions.
- Every multi-statement write uses `withTransaction` with row locks and revalidation inside the transaction. Keep this pattern.
- Production authentication is deliberately disabled by a startup guard.
- Answer keys live in a separate table so they can later be restricted to scoring and review roles.
- Exams must stay data-driven (ADR-0002). New question types are registered capabilities, not exam-specific code.
