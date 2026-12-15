# Session Handover Report

**Session:** 2026-12-12 to 2026-12-15, Sprint 1, Iteration 1 identity and the first content story (Claude, requested by Prabhi)
**PRs:** #45–#54 merged (Sprint 1 platform, ID-1, ID-2, ID-3 and their docs PRs). #55 (`feat/ct1-exam-config`, CT-1) open.
**Overwrite this file at the end of every session.**

## Session Summary

### Completed Tasks
- Sprint 1 platform work: TD-1 (#45), TD-2/TD-3 (#46), TD-6/TD-7 (#47), OBS-1/OBS-3 (#48).
- **ID-1** (#50), **ID-2** (#52), **ID-3** (#54, with docs #53): registration, verification, sign-in, `/auth/me`, refresh rotation, logout and session list, all development only behind `AUTH_ENABLED`.
- **CT-1** (#55, development only; owner chose CT-1 over ID-4 on 2026-12-13): exam catalog. Migration 0007 seeds `exam.configure`/`exam.publish` and the roles `exam_administrator`/`exam_publisher`, and allows one draft per exam. `/admin/exams` creates exams, starts draft versions (copying the last version), edits title/locale/config, adds/edits/deletes subject → chapter → topic nodes and publishes. Public `GET /exams`, `/exams/{id}` and `/exams/{id}/curriculum` serve the newest published version. Capability registry stub for ADR 0002. Shared `readBody`/`validationError` moved to `src/platform/request-body.ts`.

## Files Modified (CT-1, #55)
- **Created:** `apps/api/src/features/exam-catalog/` (`capabilities.ts`, `catalog-input.ts`, `catalog-errors.ts`, `exam-catalog.ts`, `exams.controller.ts`, `admin-exams.controller.ts`, `exam-catalog.module.ts`, `feature.md`), `src/platform/request-body.ts`, `migrations/0007_exam_configuration.sql`, `test/exam-catalog.test.mjs`, `test-db/exam-configuration.test.mjs`.
- **Modified:** `src/platform/app.module.ts`, `src/features/identity/auth.controller.ts` (uses the shared body helpers), `test-db/exam-catalog.test.mjs` (second draft now on a second exam because of the one-draft index).

## Documents Updated
README, PROJECT_OVERVIEW, ARCHITECTURE, SYSTEM_DESIGN, DATABASE_DESIGN, API_DOCUMENTATION, `docs/api/v1.md`, SETUP_GUIDE (exam walkthrough), SECURITY_GUIDE, TESTING_GUIDE, BACKLOG, ROADMAP, CHANGELOG, PROJECT_STATUS_REPORT, HANDOVER_DOCUMENT, `docs/context.md`, REQ-002, ADR 0002 (stub note), test map, gap analysis, exam-catalog `feature.md`, this report.

## Features Completed
Identity for local development, and exam/curriculum configuration with a public published catalog. Not usable by real users: production auth is disabled and there are no admin, web or mobile screens.

## Backlog Changes
- **Closed:** TD-1, TD-2, TD-3, TD-6, TD-7, OBS-1, OBS-3; ID-1, ID-2, ID-3 and CT-1 done for development.
- **Follow-ups added (CT-1):** audit events for publish (AZ-1), grant endpoints (AZ-2), scoring/test-template config with TS-1, admin screens (CT-4), real NEET syllabus data from the content owner.

## Technical Debt
- **Closed:** DEBT-1, DEBT-2, DEBT-3, DEBT-6.
- **Open:** DEBT-5 900-line UI components; DEBT-7 preview scoring logic in clients only.

## Risks Identified
- Publication has no audit row until AZ-1 (logged only). Acceptable for development; must close before any real admin use.
- Exam grants are given by SQL until AZ-2.
- ADR 0002 is still Proposed although its registry stub now exists.

## Pending Work
- Review and merge #55.
- Owner decisions on CT-1: global grants count for exam permissions; out-of-scope exams answer 404; accept ADR 0002.
- CI-3 branch protection: waiting on owner approval.
- E0-1 security review (threat model, ADR 0006); E0-4 policy values.

## Recommended Next Task
**CT-2 question drafts API** (`POST /admin/questions`, `PATCH /admin/questions/{id}/draft`, topic mapping to `exam_node`). It depends on AZ-1 (audit), so the clean order is **AZ-1 → CT-2 → CT-3**. ID-4 password reset remains open whenever the owner wants it.

## Current Project State
Foundation stage; health 4.4/10 at audit. Sprint 1 platform work and ID-1 to ID-3 are on `main`; CT-1 in review. Web and mobile are synthetic previews.

## Build Status
API build, lint and format pass on #55.

## Test Status
API 116/116 unit tests (92.8% line coverage), 45/45 DB tests on PostgreSQL 16 from a fresh migrate (0001–0007), stable over three consecutive runs.

## Deployment Status
Not deployed; no target; not authorised.

## Known Issues
- Expo's `expo install --check` can turn mobile CI red when Expo ships patches (non-blocking proposal awaits the owner).
- The APK workflow's latest main run failed at the runner's Maven Central connectivity check (environment, not code).
- Mobile `npm audit` moderate findings in the Expo chain (accepted, CI-5).
- Merged branches are not auto-deleted; retarget stacked PRs to `main` after each merge.
- DB tests leave published test exams behind (immutable by design); codes carry a per-run suffix.

## Important Architectural Notes
- PostgreSQL is the source of truth. Published exam content is immutable via triggers; corrections create new versions.
- Every multi-statement write uses `withTransaction` with row locks and revalidation inside the transaction. Keep this pattern.
- Permission checks run inside the same transaction as the change they guard, from grants resolved server-side; never trust an exam ID from the client alone.
- Production authentication is deliberately disabled by a startup guard.
- Answer keys live in a separate table so they can later be restricted to scoring and review roles.
- Exams must stay data-driven (ADR-0002). New question types and node types are registered capabilities in `capabilities.ts`, not exam-specific code.
