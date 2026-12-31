# Session Handover Report

**Session:** 2026-12-12 to 2026-12-20, Sprint 1, Iteration 1 identity, exam configuration, audit and the question content path (Claude, requested by Prabhi)
**PRs:** #45–#61 merged (Sprint 1 platform, ID-1, ID-2, ID-3, CT-1, AZ-1, CT-2, the Expo 58.1.4 bump, CT-3, TS-1, TS-2 and docs PRs). #62 (`feat/ts3-scoring`, TS-3) open.
**Overwrite this file at the end of every session.**

## Session Summary

### Completed Tasks
- Sprint 1 platform work: TD-1 (#45), TD-2/TD-3 (#46), TD-6/TD-7 (#47), OBS-1/OBS-3 (#48).
- **ID-1** (#50), **ID-2** (#52), **ID-3** (#54, with docs #53): registration, verification, sign-in, `/auth/me`, refresh rotation, logout and session list, all development only behind `AUTH_ENABLED`.
- **CT-1** (#55, development only; owner chose CT-1 over ID-4 on 2026-12-13): exam catalog. Migration 0007 seeds `exam.configure`/`exam.publish` and the roles `exam_administrator`/`exam_publisher`, and allows one draft per exam. `/admin/exams` creates exams, starts draft versions (copying the last version), edits title/locale/config, adds/edits/deletes subject → chapter → topic nodes and publishes. Public `GET /exams`, `/exams/{id}` and `/exams/{id}/curriculum` serve the newest published version. Capability registry stub for ADR 0002. Shared `readBody`/`validationError` moved to `src/platform/request-body.ts`. Merged 2026-12-16.
- **AZ-1** (#56, owner said "go ahead with next" on 2026-12-16; the recommended story was taken): migration 0008 `audit_event`, append-only by trigger (update, delete, truncate). `recordAudit` in `src/platform/audit.ts` writes on the caller's transaction with the correlation ID (new `AsyncLocalStorage` in the request-context middleware) and redacted details. Audited: all exam administration changes, question draft create/update, the `student` role grant at verification. The CT-1 publish log line was replaced by the audit row. Merged 2026-12-17.
- **CT-2** (#57, merged 2026-12-19; started after Prabhi confirmed #56 was merged): migration 0009 seeds `question.author` / `question_author` and adds `question_version.topic_node_id` (trigger keeps it in the question's exam). `/admin/questions`: list (no keys), create, read (with key), revision-checked `PATCH .../draft`. Topics must be `topic` nodes of the newest published curriculum. `FieldReader`/`isUuid` moved to `src/platform/request-body.ts`. The old question-drafts DB test now uses the seeded permission.
- **#58** Expo 58.1.4 patch bump so mobile CI's `expo install --check` passed again (merged).
- **CT-3** (#59, merged 2026-12-19; started after Prabhi said "Merged. Go ahead with next backlog" on 2026-12-19): migration 0010 seeds `question.review`/`question.publish`/`question.retire` and roles `question_reviewer`/`question_publisher`; statuses `draft → in_review → approved → published → retired`; append-only `question_review`; a lifecycle trigger freezes non-draft content and enforces transitions. `QuestionWorkflow` with routes `submit`, `withdraw`, `reviews` (GET/POST), `publish`, `retire`; self-review refused; audited. Reviewers and publishers can read questions; the list has a `status` filter.
- **TS-1** (#60, merged 2026-12-20; started after Prabhi said "Merged. Go ahead with next backlog" again on 2026-12-19): migration 0011 adds versioned test templates (immutable once published) and append-only test snapshots that may hold only published questions. `/admin/test-templates` create/edit/new draft/publish (exam permissions; sections checked against the published curriculum's subjects). Students: `GET /test-templates`, `POST /tests` (seeded reproducible selection by subject, `Idempotency-Key`, `409 insufficient-questions`), `GET /tests/{id}` (owner only, no keys). ADR 0003 gained an implementation-status note.
- **TS-2** (#61, merged 2026-12-20; started after Prabhi said "Merged. Go ahead with next backlog" on 2026-12-20; the coordinator asked for flagged placeholder timing rules as with ID-1): migration 0012 `attempt` (one per test, owner FK, immutable timing) and `attempt_response` (revision, last idempotency key and request hash; trigger enforces deadline + 15 s grace and forward-only revisions). `POST /tests/{id}/attempts` (start/resume), `GET /attempts/{id}` (restore, `expired` from server clock), `PUT /attempts/{id}/responses/{qv}` (required `Idempotency-Key`, `expectedRevision`, replay/conflict codes). `no-store` on attempt responses.
- **TS-3** (#62, started after #61 merged; the coordinator relayed Prabhi's standing "go ahead with next" and asked for a flagged rounding placeholder): migration 0013 (submitted attempts, append-only `attempt_result` and `attempt_item_score`); pure scorer `single-choice-v1`; `POST /attempts/{id}/submit` (idempotent), `GET .../result` (expired attempts submitted lazily), `GET .../review` (keys only after submission). Placeholders: whole-percent accuracy rounded half up, lazy expiry submit, review on submission.

## Files Modified (TS-3, #62)
- **Created:** `apps/api/migrations/0013_attempt_scoring.sql`, `src/features/test-delivery/scoring.ts`, `results.ts`, `test/scoring.test.mjs`, `test-db/test-scoring.test.mjs`.
- **Modified:** `attempts.ts` (submitted status, `pastGrace`, `attempt-submitted`), `attempts.controller.ts` (submit, result, review routes), `test-delivery.module.ts`, test-delivery `feature.md`.

## Files Modified (TS-2, #61)
- **Created:** `apps/api/migrations/0012_test_attempts.sql`, `src/features/test-delivery/attempts.ts`, `attempts.controller.ts`, `test/attempts.test.mjs`, `test-db/test-attempts.test.mjs`.
- **Modified:** `test-delivery.module.ts`, test-delivery `feature.md`.

## Files Modified (TS-1, #60)
- **Created:** `apps/api/migrations/0011_test_generation.sql`, `src/features/test-delivery/` (`template-input.ts`, `test-templates.ts`, `test-generation.ts`, `delivery-errors.ts`, `admin-test-templates.controller.ts`, `tests.controller.ts`, `test-delivery.module.ts`, `feature.md`), `test/test-delivery.test.mjs`, `test-db/test-generation.test.mjs`.
- **Modified:** `src/platform/app.module.ts`.

## Files Modified (CT-3, #59)
- **Created:** `apps/api/migrations/0010_question_review_publish.sql`, `src/features/question-bank/question-workflow.ts`, `test/question-workflow.test.mjs`, `test-db/question-review.test.mjs`.
- **Modified:** `admin-questions.controller.ts` (workflow routes, status filter, non-draft PATCH), `question-author-access.ts` (`requireQuestionPermission`), `question-drafts.ts` (`updated_by`, reads for reviewers/publishers, status filter), `question-bank.module.ts`, `test/admin-questions.test.mjs`, `test/question-drafts.test.mjs`.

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
TS-3: BACKLOG (TS-2 merged, TS-3 done with placeholder rules), ROADMAP, API_DOCUMENTATION, `docs/api/v1.md`, DATABASE_DESIGN §3.13, ARCHITECTURE, SYSTEM_DESIGN, SECURITY_GUIDE, TESTING_GUIDE, SETUP_GUIDE (submit and review), CHANGELOG, PROJECT_STATUS_REPORT, HANDOVER_DOCUMENT, `docs/context.md`, REQ-003, REQ-008, test map, gap analysis (FG-3), test-delivery `feature.md`, this report.

TS-2: BACKLOG (TS-1 merged, TS-2 done with placeholder rules), ROADMAP, API_DOCUMENTATION, `docs/api/v1.md`, DATABASE_DESIGN §3.12, ARCHITECTURE, SYSTEM_DESIGN, SECURITY_GUIDE, TESTING_GUIDE, SETUP_GUIDE (attempt walkthrough), CHANGELOG, PROJECT_STATUS_REPORT, HANDOVER_DOCUMENT, `docs/context.md`, REQ-003, test map, gap analysis (FG-3), test-delivery `feature.md`, this report.

TS-1: BACKLOG (CT-3 merged, TS-1 done), ROADMAP, API_DOCUMENTATION, `docs/api/v1.md`, DATABASE_DESIGN §3.11, ARCHITECTURE, SYSTEM_DESIGN, SECURITY_GUIDE, TESTING_GUIDE, SETUP_GUIDE (test walkthrough), CHANGELOG, PROJECT_STATUS_REPORT, HANDOVER_DOCUMENT, `docs/context.md`, REQ-003, ADR 0003 (implementation note), test map, gap analysis (FG-3), new test-delivery `feature.md`, this report.

CT-3: BACKLOG (CT-2 merged, CT-3 done), ROADMAP, API_DOCUMENTATION, `docs/api/v1.md`, DATABASE_DESIGN §3.10, ARCHITECTURE, SYSTEM_DESIGN, SECURITY_GUIDE, TESTING_GUIDE, SETUP_GUIDE (review walkthrough), CHANGELOG, PROJECT_STATUS_REPORT, HANDOVER_DOCUMENT, `docs/context.md`, REQ-002, test map, gap analysis (FG-4), question-bank `feature.md`, this report.

CT-2: API_DOCUMENTATION, `docs/api/v1.md`, SETUP_GUIDE (authoring walkthrough), DATABASE_DESIGN §3.9, ARCHITECTURE, SYSTEM_DESIGN, SECURITY_GUIDE, TESTING_GUIDE, BACKLOG (AZ-1 merged, CT-2 done), ROADMAP, CHANGELOG, PROJECT_STATUS_REPORT, HANDOVER_DOCUMENT, PROJECT_OVERVIEW, `docs/context.md`, REQ-002, test map, gap analysis (FG-4), question-bank `feature.md`, this report.

AZ-1: ARCHITECTURE, SYSTEM_DESIGN, DATABASE_DESIGN (§3.8), API_DOCUMENTATION, `docs/api/v1.md` §17.3, SECURITY_GUIDE, TESTING_GUIDE, BACKLOG (CT-1 merged, AZ-1 done), ROADMAP, CHANGELOG, PROJECT_STATUS_REPORT, HANDOVER_DOCUMENT, `docs/context.md`, `docs/privacy.md`, REQ-008, test map, gap analysis (SG-7), three `feature.md` files, this report.

CT-1: README, PROJECT_OVERVIEW, ARCHITECTURE, SYSTEM_DESIGN, DATABASE_DESIGN, API_DOCUMENTATION, `docs/api/v1.md`, SETUP_GUIDE (exam walkthrough), SECURITY_GUIDE, TESTING_GUIDE, BACKLOG, ROADMAP, CHANGELOG, PROJECT_STATUS_REPORT, HANDOVER_DOCUMENT, `docs/context.md`, REQ-002, ADR 0002 (stub note), test map, gap analysis, exam-catalog `feature.md`, this report.

## Features Completed
Identity for local development, exam/curriculum configuration with a public published catalog, an append-only audit trail for privileged changes, an authoring, review and publication API for single-choice questions, test templates with seeded test generation, attempts with idempotent answer saves under a server deadline, and server scoring with post-submission review. Not usable by real users: production auth is disabled and there are no admin, web or mobile screens.

## Backlog Changes
- **Closed:** TD-1, TD-2, TD-3, TD-6, TD-7, OBS-1, OBS-3; ID-1, ID-2, ID-3, CT-1, AZ-1, CT-2, CT-3, TS-1, TS-2 and TS-3 done for development.
- **Follow-ups added (TS-3):** audited recalculation; scheduled auto-submit of expired attempts; explanations in review; scored-attempt analytics events; scorers for more question types (CT-6).
- **Follow-ups added (TS-2):** submit and scoring including expired attempts (TS-3); decided pause/deadline/attempt-limit rules; `visited` flags and offline operation logs; save rate limits.
- **Follow-ups added (TS-1):** test history (`GET /tests`); difficulty, chapter and PYQ selection rules; per-user generation limits; entitlement checks; template admin screens (CT-4).
- **Follow-ups added (CT-3):** new version from a published question; student read path for published questions (TS-1); review queue screens (CT-4); rejection notifications.
- **Follow-ups added (CT-2):** pagination/search (CT-4); re-mapping drafts after a new curriculum version; explanations, assets and media policy.
- **Follow-ups added (AZ-1):** `GET /admin/audit-events` with `audit.read`; audit for AZ-2 grants, CT-3 publication and user disablement; refresh-reuse security events; retention period; `INSERT`-only runtime grant on `audit_event` (AZ-3).
- **Follow-ups added (CT-1):** audit events for publish (AZ-1), grant endpoints (AZ-2), scoring/test-template config with TS-1, admin screens (CT-4), real NEET syllabus data from the content owner.

## Technical Debt
- **Closed:** DEBT-1, DEBT-2, DEBT-3, DEBT-6.
- **Open:** DEBT-5 900-line UI components; DEBT-7 preview scoring logic in clients only.

## Risks Identified
- Audit retention has no approved period yet (E0 privacy decision); rows are kept forever for now.
- The application DB user can still technically insert arbitrary audit rows; AZ-3 role separation should limit it.
- Exam and question grants are given by SQL until AZ-2.
- TS-2 timing rules are placeholders (one attempt per test, no pause, 15 s grace) until the Product Owner decides; expired attempts are submitted lazily (on submit or result read), not by a scheduled job.
- TS-3 rounding and review timing are placeholders (whole-percent accuracy rounded half up; review opens on submission).
- Any signed-in user can generate unlimited tests until entitlement and limit policies exist.
- Review DB tests leave published questions and reviews behind (they are permanent by design), so test databases grow; use fresh `aspiriq_test_*` databases.
- ADR 0002 is still Proposed although its registry stub now exists.

## Pending Work
- Review and merge #62.
- Owner decisions on TS-3: placeholder rounding and review timing; negative totals allowed; no in-place recalculation.
- Owner decisions on TS-2: the placeholder timing rules; saves not audited; only the latest idempotency key per question is remembered.
- Owner decisions on TS-1: any signed-in user may generate tests; templates reuse exam permissions; one mark scheme per template; subject-only selection; no generation limit; accept ADR 0003.
- Owner decisions on CT-3: publishers may publish questions they authored if someone else approved; rejection returns the same version to `draft`; `question_publisher` also retires; reviewers and publishers see answer keys.
- Owner decisions on CT-2: one topic per question; topics only (not chapters/subjects); newest published curriculum; list capped at 100 until CT-4.
- Owner decisions on CT-1: global grants count for exam permissions; out-of-scope exams answer 404; accept ADR 0002.
- CI-3 branch protection: waiting on owner approval.
- E0-1 security review (threat model, ADR 0006); E0-4 policy values.

## Recommended Next Task
**TS-4 web integration**: an API client in the web app, sign-in pages, and the real test player (start, save, submit, result) replacing the synthetic data source while keeping the tested `practice-model` UI logic. It is the first story that makes the server loop usable in a browser. Production auth stays off. ID-4 password reset remains open whenever the owner wants it.

## Current Project State
Foundation stage; health 4.4/10 at audit. Sprint 1 platform work, ID-1 to ID-3, CT-1, AZ-1, CT-2, CT-3, TS-1 and TS-2 are on `main`; TS-3 in review. The whole server test loop (generate, attempt, save, submit, score, review) exists for development; no client uses it yet. Web and mobile are synthetic previews.

## Build Status
API build, lint and format pass on #62.

## Test Status
API 170/170 unit tests (95.5% line coverage), 65/65 DB tests on PostgreSQL 16 from a fresh migrate (0001–0013), stable over three consecutive runs.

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
