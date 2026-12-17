# Session Handover Report

**Session:** 2026-12-12 to 2026-12-17, Sprint 1, Iteration 1 identity, exam configuration, audit and question drafts (Claude, requested by Prabhi)
**PRs:** #45–#56 merged (Sprint 1 platform, ID-1, ID-2, ID-3, CT-1, AZ-1 and docs PRs). #57 (`feat/ct2-question-drafts`, CT-2) open.
**Overwrite this file at the end of every session.**

## Session Summary

### Completed Tasks
- Sprint 1 platform work: TD-1 (#45), TD-2/TD-3 (#46), TD-6/TD-7 (#47), OBS-1/OBS-3 (#48).
- **ID-1** (#50), **ID-2** (#52), **ID-3** (#54, with docs #53): registration, verification, sign-in, `/auth/me`, refresh rotation, logout and session list, all development only behind `AUTH_ENABLED`.
- **CT-1** (#55, development only; owner chose CT-1 over ID-4 on 2026-12-13): exam catalog. Migration 0007 seeds `exam.configure`/`exam.publish` and the roles `exam_administrator`/`exam_publisher`, and allows one draft per exam. `/admin/exams` creates exams, starts draft versions (copying the last version), edits title/locale/config, adds/edits/deletes subject → chapter → topic nodes and publishes. Public `GET /exams`, `/exams/{id}` and `/exams/{id}/curriculum` serve the newest published version. Capability registry stub for ADR 0002. Shared `readBody`/`validationError` moved to `src/platform/request-body.ts`. Merged 2026-12-16.
- **AZ-1** (#56, owner said "go ahead with next" on 2026-12-16; the recommended story was taken): migration 0008 `audit_event`, append-only by trigger (update, delete, truncate). `recordAudit` in `src/platform/audit.ts` writes on the caller's transaction with the correlation ID (new `AsyncLocalStorage` in the request-context middleware) and redacted details. Audited: all exam administration changes, question draft create/update, the `student` role grant at verification. The CT-1 publish log line was replaced by the audit row. Merged 2026-12-17.
- **CT-2** (#57, started after Prabhi confirmed #56 was merged): migration 0009 seeds `question.author` / `question_author` and adds `question_version.topic_node_id` (trigger keeps it in the question's exam). `/admin/questions`: list (no keys), create, read (with key), revision-checked `PATCH .../draft`. Topics must be `topic` nodes of the newest published curriculum. `FieldReader`/`isUuid` moved to `src/platform/request-body.ts`. The old question-drafts DB test now uses the seeded permission.

## Files Modified (CT-2, #57)
- **Created:** `apps/api/migrations/0009_question_topic_mapping.sql`, `src/features/question-bank/admin-questions.controller.ts`, `test/admin-questions.test.mjs`, `test-db/question-authoring.test.mjs`.
- **Modified:** `question-drafts.ts` (topic, get, list, code-taken), `question-bank.module.ts`, `src/platform/request-body.ts`, `features/exam-catalog/catalog-input.ts` (re-exports), `test-db/question-drafts.test.mjs` (seeded permission).

## Files Modified (AZ-1, #56)
- **Created:** `apps/api/migrations/0008_audit_event.sql`, `src/platform/audit.ts`, `test/audit.test.mjs`, `test-db/audit-events.test.mjs`.
- **Modified:** `src/platform/request-context.ts` (`currentCorrelationId`), `features/exam-catalog/{exam-catalog,admin-exams.controller}.ts`, `features/question-bank/question-drafts.ts`, `features/identity/email-verification.ts`, `test/exam-catalog.test.mjs`.

## Files Modified (CT-1, #55)
- **Created:** `apps/api/src/features/exam-catalog/` (`capabilities.ts`, `catalog-input.ts`, `catalog-errors.ts`, `exam-catalog.ts`, `exams.controller.ts`, `admin-exams.controller.ts`, `exam-catalog.module.ts`, `feature.md`), `src/platform/request-body.ts`, `migrations/0007_exam_configuration.sql`, `test/exam-catalog.test.mjs`, `test-db/exam-configuration.test.mjs`.
- **Modified:** `src/platform/app.module.ts`, `src/features/identity/auth.controller.ts` (uses the shared body helpers), `test-db/exam-catalog.test.mjs` (second draft now on a second exam because of the one-draft index).

## Documents Updated
CT-2: API_DOCUMENTATION, `docs/api/v1.md`, SETUP_GUIDE (authoring walkthrough), DATABASE_DESIGN §3.9, ARCHITECTURE, SYSTEM_DESIGN, SECURITY_GUIDE, TESTING_GUIDE, BACKLOG (AZ-1 merged, CT-2 done), ROADMAP, CHANGELOG, PROJECT_STATUS_REPORT, HANDOVER_DOCUMENT, PROJECT_OVERVIEW, `docs/context.md`, REQ-002, test map, gap analysis (FG-4), question-bank `feature.md`, this report.

AZ-1: ARCHITECTURE, SYSTEM_DESIGN, DATABASE_DESIGN (§3.8), API_DOCUMENTATION, `docs/api/v1.md` §17.3, SECURITY_GUIDE, TESTING_GUIDE, BACKLOG (CT-1 merged, AZ-1 done), ROADMAP, CHANGELOG, PROJECT_STATUS_REPORT, HANDOVER_DOCUMENT, `docs/context.md`, `docs/privacy.md`, REQ-008, test map, gap analysis (SG-7), three `feature.md` files, this report.

CT-1: README, PROJECT_OVERVIEW, ARCHITECTURE, SYSTEM_DESIGN, DATABASE_DESIGN, API_DOCUMENTATION, `docs/api/v1.md`, SETUP_GUIDE (exam walkthrough), SECURITY_GUIDE, TESTING_GUIDE, BACKLOG, ROADMAP, CHANGELOG, PROJECT_STATUS_REPORT, HANDOVER_DOCUMENT, `docs/context.md`, REQ-002, ADR 0002 (stub note), test map, gap analysis, exam-catalog `feature.md`, this report.

## Features Completed
Identity for local development, exam/curriculum configuration with a public published catalog, an append-only audit trail for privileged changes, and an authoring API for single-choice question drafts. Not usable by real users: production auth is disabled and there are no admin, web or mobile screens.

## Backlog Changes
- **Closed:** TD-1, TD-2, TD-3, TD-6, TD-7, OBS-1, OBS-3; ID-1, ID-2, ID-3, CT-1, AZ-1 and CT-2 done for development.
- **Follow-ups added (CT-2):** pagination/search (CT-4); re-mapping drafts after a new curriculum version; explanations, assets and media policy.
- **Follow-ups added (AZ-1):** `GET /admin/audit-events` with `audit.read`; audit for AZ-2 grants, CT-3 publication and user disablement; refresh-reuse security events; retention period; `INSERT`-only runtime grant on `audit_event` (AZ-3).
- **Follow-ups added (CT-1):** audit events for publish (AZ-1), grant endpoints (AZ-2), scoring/test-template config with TS-1, admin screens (CT-4), real NEET syllabus data from the content owner.

## Technical Debt
- **Closed:** DEBT-1, DEBT-2, DEBT-3, DEBT-6.
- **Open:** DEBT-5 900-line UI components; DEBT-7 preview scoring logic in clients only.

## Risks Identified
- Audit retention has no approved period yet (E0 privacy decision); rows are kept forever for now.
- The application DB user can still technically insert arbitrary audit rows; AZ-3 role separation should limit it.
- Exam grants are given by SQL until AZ-2.
- ADR 0002 is still Proposed although its registry stub now exists.

## Pending Work
- Review and merge #57.
- Owner decisions on CT-2: one topic per question; topics only (not chapters/subjects); newest published curriculum; list capped at 100 until CT-4.
- Owner decisions on CT-1: global grants count for exam permissions; out-of-scope exams answer 404; accept ADR 0002.
- CI-3 branch protection: waiting on owner approval.
- E0-1 security review (threat model, ADR 0006); E0-4 policy values.

## Recommended Next Task
**CT-3 review and publish** (new statuses `in_review`/`published`/`retired`, separation of duties, immutable published versions). It completes the content path needed by **TS-1** test generation. ID-4 password reset remains open whenever the owner wants it.

## Current Project State
Foundation stage; health 4.4/10 at audit. Sprint 1 platform work, ID-1 to ID-3, CT-1 and AZ-1 are on `main`; CT-2 in review. Web and mobile are synthetic previews.

## Build Status
API build, lint and format pass on #57.

## Test Status
API 130/130 unit tests (93.1% line coverage), 52/52 DB tests on PostgreSQL 16 from a fresh migrate (0001–0009), stable over three consecutive runs.

## Deployment Status
Not deployed; no target; not authorised.

## Known Issues
- Expo's `expo install --check` can turn mobile CI red when Expo ships patches (non-blocking proposal awaits the owner).
- The APK workflow's latest main run failed at the runner's Maven Central connectivity check (environment, not code).
- Mobile `npm audit` moderate findings in the Expo chain (accepted, CI-5).
- Merged branches are not auto-deleted; retarget stacked PRs to `main` after each merge.
- DB tests leave published test exams and audit rows behind (both immutable by design); codes carry a per-run suffix.

## Important Architectural Notes
- PostgreSQL is the source of truth. Published exam content is immutable via triggers; corrections create new versions.
- Every multi-statement write uses `withTransaction` with row locks and revalidation inside the transaction. Keep this pattern.
- Privileged writes end with `recordAudit` on the same transaction; never write audit rows outside the change's transaction or put request bodies, tokens or answer keys in details.
- Permission checks run inside the same transaction as the change they guard, from grants resolved server-side; never trust an exam ID from the client alone.
- Production authentication is deliberately disabled by a startup guard.
- Answer keys live in a separate table so they can later be restricted to scoring and review roles.
- Exams must stay data-driven (ADR-0002). New question types and node types are registered capabilities in `capabilities.ts`, not exam-specific code.
