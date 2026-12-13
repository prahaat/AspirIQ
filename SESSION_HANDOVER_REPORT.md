# Session Handover Report

**Session:** 2026-12-12 to 2026-12-13, Sprint 1 and Iteration 1 identity (Claude, requested by Prabhi)
**PRs:** #45–#50 merged (TD-1, TD-2, TD-3, TD-6, TD-7, OBS-1, OBS-3, ID-1). #51 (docs: ID-1 merged) merged. #52 (ID-2) merged on 2026-12-13. #53 (docs) open. #54 (`feat/id3-sessions`, ID-3) open; it contains #53's commit.
**Overwrite this file at the end of every session.**

## Session Summary

### Completed Tasks
- Sprint 1 platform work: TD-1 (#45), TD-2/TD-3 (#46), TD-6/TD-7 (#47), OBS-1/OBS-3 (#48).
- **ID-1** (#50, development only): `POST /auth/register`, `POST /auth/verify-email`, Redis limits that fail closed, dev mailbox `EmailSender`, migration 0005 seeds `student`, draft threat model.
- **ID-3** (#54, development only): `POST /auth/refresh` (rotation, reuse revokes the family), `POST /auth/logout`, `GET /me/sessions`, `DELETE /me/sessions/{id}`; threat model rows T16–T18; DB test files now run one at a time (a shared-database flake).
- **ID-2** (#52, development only): [ADR 0006](docs/decisions/0006-opaque-access-tokens.md) opaque access tokens (Proposed); migration 0006 adds `auth_session.access_hash` and `access_expires_at`; `POST /auth/login` (same 401 for every failure, per-IP and per-address limits, scrypt concurrency cap); `AccessTokenGuard`; `GET /auth/me`; threat model rows T11–T15.

## Files Modified (ID-3, #54)
- **Created:** `apps/api/src/features/identity/{sessions,sessions.controller}.ts`, `test/sessions.test.mjs`, `test-db/sessions.test.mjs`.
- **Modified:** `auth.controller.ts`, `access-tokens.ts` (actor `familyId`), `identity.module.ts`, `src/platform/config.ts`, `package.json` (`test:db` concurrency), `test/{config,sign-in}.test.mjs`.

## Files Modified (ID-2, #52)
- **Created:** `apps/api/src/features/identity/{access-tokens,access-token.guard}.ts`, `src/platform/hash-limiter.ts`, `migrations/0006_session_access_tokens.sql`, `test/sign-in.test.mjs`, `test-db/sign-in.test.mjs`, `docs/decisions/0006-opaque-access-tokens.md`.
- **Modified:** `auth.controller.ts`, `identity.module.ts`, `password-authentication.ts` (optional access token), `src/platform/{config,platform.module}.ts`, `test/{api,config,session-creation}.test.mjs`.

## Documents Updated
README, PROJECT_OVERVIEW, ARCHITECTURE, SYSTEM_DESIGN, DATABASE_DESIGN, API_DOCUMENTATION, `docs/api/v1.md`, SETUP_GUIDE (env table, sign-in walkthrough), SECURITY_GUIDE, ADR log and register, BACKLOG, RISK_REGISTER, CHANGELOG, PROJECT_STATUS_REPORT, HANDOVER_DOCUMENT, `docs/context.md`, REQ-001, test map, gap analysis, identity `feature.md`, threat model, this report.

## Features Completed
Registration, verification, sign-in and `/auth/me` for local development. Not usable by real users: production auth is disabled and there are no web or mobile sign-in screens.

## Backlog Changes
- **Closed:** TD-1, TD-2, TD-3, TD-6, TD-7, OBS-1, OBS-3; ID-1, ID-2 and ID-3 done for development.
- **Follow-ups added:** ID-1 (production email adapter, existing-account notice, reissue revocation, `trust proxy`, web pages); ID-2 (web refresh cookie, mobile SecureStore wiring, `PATCH /me`, `last_used_at`); ID-3 (reuse grace period decision, security-event store, device names).

## Technical Debt
- **Closed:** DEBT-1, DEBT-2, DEBT-3, DEBT-6.
- **Open:** DEBT-5 900-line UI components; DEBT-7 preview scoring logic in clients only.

## Risks Identified
R-5 further mitigated (login limits, hashing cap). New residual risks in the threat model: targeted lockout via the per-address login limit, per-process hashing cap, tokens in JSON bodies until the web cookie transport exists.

## Pending Work
- Merge #54 (includes #53).
- CI-3 branch protection: waiting on owner approval.
- E0-1 security review (threat model, ADR 0006); E0-4 policy values.

## Recommended Next Task
Either **ID-4 password reset** (finishes the identity epic) or **CT-1 exam configuration** (starts the content track toward Milestone M1). Owner to choose.

## Current Project State
Foundation stage; health 4.4/10 at audit. Sprint 1 platform work, ID-1 and ID-2 are on `main`; ID-3 in review. Web and mobile are synthetic previews.

## Build Status
API build, lint and format pass on #54.

## Test Status
API 95/95 unit tests (93.7% line coverage), 41/41 DB tests on PostgreSQL 16 from a fresh migrate (0001–0006), stable over four consecutive runs.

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
