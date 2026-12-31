# AspirIQ Backlog

**Live document.** Update item status in the same PR that changes it. Created by the takeover audit (Phase 5) on 2026-12-11. All items are **Open** at creation; record `Done (#46)` next to an item when it closes. Debt is also tracked, with its own DEBT-* IDs, in [`TECHNICAL_DEBT_REGISTER.md`](TECHNICAL_DEBT_REGISTER.md).

**Sources:** prioritized backlog (`docs/01-product-and-requirements.md` §1.6), REQ-001…REQ-010 acceptance criteria, handover notes in `docs/context.md`, open gaps in `docs/testing/test-map.md`, pipeline gaps in `docs/pipeline/*.md`, and code analysis during this audit. No `TODO`/`FIXME` comments exist in the code.

**Conventions**

- Hierarchy: **Epic → Feature → User story → Technical tasks.**
- Priority: **P0** foundation blocker · **P1** first-release must (Iterations 1–3) · **P2** subsequent release · **P3** future.
- Complexity: S / M / L / XL. Effort in ideal engineer-days (d), excluding review and decision waiting time.
- Risk: Low / Medium / High (delivery or security risk).
- Items marked **(audit)** were added by this audit; everything else traces to an existing document.
- Detailed stories are written for the next delivery window (Epics E0–E4). Later epics are listed at feature level and should be decomposed when they are scheduled.

## Recommended order

1. **E0 Governance decisions** run in parallel and unblock real users; they are not engineering work.
2. **E1 Platform hardening** items TD-1 to TD-3 before new modules are added, so the structure is settled once.
3. **E2 Identity** to a usable sign-in, then **E3 Content** to published single-choice NEET questions, then **E4 Test delivery**. Together these make the first end-to-end student journey (Iteration 1).
4. Iteration 2–3 features (E5) follow.

---

## E0 — Governance and launch decisions (P0)

**Business value:** Without these, no real student data or content may be used, regardless of engineering progress.

| ID | Item | Acceptance criteria | Owner needed | Priority | Risk |
|---|---|---|---|---|---|
| E0-1 | Assign Product Owner, Security/Privacy Owner and a distinct Backup Owner | Names recorded in `docs/context.md`; backup owner has verified build/restore access (GOV-4) | Prabhi | P0 | High |
| E0-2 | Decide launch jurisdiction, data residency, child/guardian consent and retention periods | Decisions recorded in `docs/privacy.md` with numeric retention per data class | Privacy Owner | P0 | High |
| E0-3 | Content licensing and NEET source policy | Approved sources, licence terms and attribution rules recorded; first licensed content set identified | Product Owner | P0 | High |
| E0-4 | Approve auth policy values | Password policy, verification/reset/access/refresh lifetimes, rate limits, email provider | Security Owner | P0 | High |
| E0-5 | Select hosting provider and environments | ADR for hosting, region, managed Postgres/Redis/storage; staging and production accounts | Technical Owner | P0 | Medium |
| E0-6 | Business targets | Forecast users, peak concurrent attempts, pricing model; feeds REQ-009 capacity targets | Product Owner | P1 | Medium |

---

## E1 — Platform foundation and technical debt (P0)

### Feature E1.F1 — Settle module structure (audit)

**Story TD-1 — Done (#45):** *As a maintainer, I want the code layout and the documented layout to agree, so that new features follow one pattern.*
- **AC:** Given the decision is made, when a new feature is added, then it follows the documented folder pattern and includes `feature.md`; `docs/02` §12–14 and `docs/features.md` match the tree.
- **Tasks:** write ADR-0005 (keep `src/<feature>` or move to `src/features/<feature>`); move `identity` and `questions` accordingly; add `feature.md` for each; update `docs/features.md`.
- **Dependencies:** none · **Priority:** P0 · **Complexity:** S · **Risk:** Low · **Effort:** 1 d

**Story TD-2 — Done (#46):** *As a developer, I want domain services wired into Nest dependency injection with one shared connection pool, so that controllers can use them.*
- **AC:** Given the API starts with `DATABASE_URL`, then one `pg.Pool` provider is created, injected into readiness, identity and question services, and closed on shutdown; existing tests still pass.
- **Tasks:** `DatabaseModule` providing `Pool`; `IdentityModule`, `QuestionsModule`; refactor `DatabaseReadinessService` to use the shared pool with a short query timeout; pool sizing from config.
- **Dependencies:** TD-1 · **Priority:** P0 · **Complexity:** M · **Risk:** Low · **Effort:** 1.5 d

**Story TD-3 — Done (#46):** *As a developer, I want validated configuration, so that the API fails fast on bad settings.*
- **AC:** Missing/invalid `DATABASE_URL`, `PORT`, `AUTH_ENABLED`, lifetimes → startup error naming the key, never the value.
- **Tasks:** config schema module; replace direct `process.env` reads; document keys in README.
- **Note:** token lifetimes are not configuration yet; they stay as bounded call arguments until E0-4 approves values, and ID-1 adds them to `loadConfig`. `assertProductionAuthDisabled` still reads `process.env` on purpose so the guard works without the config module.
- **Priority:** P0 · **Complexity:** S · **Risk:** Low · **Effort:** 1 d

### Feature E1.F2 — Documentation corrections (audit)

**Story TD-4 — Done (#42):** Correct stale documents listed in the [inventory](docs/takeover/02-documentation-inventory.md): `STACK.md` web row and unused libraries; `docs/context.md` mobile row; REQ-001 summary in `docs/01` §2.3 and US-01 (password, not OTP/OAuth); standards-adoption note.
- **AC:** No document claims a library or state the code contradicts. · **Priority:** P0 · **Complexity:** S · **Risk:** Low · **Effort:** 0.5 d

**Story TD-5:** Add ADRs for decisions already in code: password auth model, scrypt parameters, plain CSS instead of Tailwind (or adopt Tailwind), SQLCipher on mobile, self-hosted runner routing.
- **Priority:** P1 · **Complexity:** S · **Effort:** 1 d

### Feature E1.F3 — Supply chain and CI hardening

| ID | Story / task | AC | Priority | Cx | Risk | Effort |
|---|---|---|---|---|---|---|
| TD-6 (audit) — Done (#47) | Pin web dev dependencies exactly (`typescript`, `eslint`, `@types/*` use caret ranges) | `package.json` has exact versions; lockfile unchanged in behaviour | P1 | S | Low | 0.25 d |
| TD-7 (audit) — Done (#47) | Digest-pin `redis:7-alpine` and `node:24-alpine` images | Compose and Dockerfile reference `@sha256:` digests | P1 | S | Low | 0.25 d |
| CI-1 | Add SAST (e.g. CodeQL or Semgrep) and licence scanning to CI | Job runs on PRs; findings fail at agreed severity | P1 | M | Medium | 1 d |
| CI-2 | Changed-source-line coverage gate | Coverage reported on changed TS lines via source maps | P2 | M | Low | 1.5 d |
| CI-3 | Branch protection and required `CI result` check | Settings recorded with date in `docs/pipeline/workflows.md` | P0 | S | Medium | 0.25 d |
| CI-4 | Runner provisioning and smoke evidence | `docs/pipeline/runners.md` evidence list complete | P1 | S | Medium | 0.5 d |
| CI-5 | Reassess mobile moderate audit findings | Documented accept/upgrade decision | P2 | S | Low | 0.25 d |

### Feature E1.F4 — Observability baseline

| ID | Story | AC | Priority | Cx | Effort |
|---|---|---|---|---|---|
| OBS-1 — Done (#48) | Structured JSON logs with request correlation ID propagated from an inbound header | Every request log has method, route, status, duration, correlation ID; no secrets | P1 | M | 1 d |
| OBS-2 | Metrics endpoint (RED metrics, pool stats) | Scrapable metrics; documented | P2 | M | 1 d |
| OBS-3 — Done (#48) | Error envelope: add `validation-error`, `conflict`, `unauthorized`, `forbidden`, `rate-limited` codes per `docs/api/v1.md` §15.5 | Contract tests for each code | P1 | S | 0.5 d |

---

## E2 — Identity and sessions (REQ-001, REQ-008) — Iteration 0/1

**Business value:** Students' progress becomes recoverable and owned; every later feature depends on a trusted user identity.

### Feature E2.F1 — Public registration and verification

**Story ID-1 — Done for development (#50; production needs E0-1 review and E0-4 values):** *As a student, I want to register with my email and confirm it, so that I can create an account that only I control.*
- **AC:** (REQ-001 AC-1) Given a new email, when I register, then I receive a verification link and the response is identical whether or not the address exists; given a valid token, when I set my name and password, then my account is active with the `student` role; given an expired or used token, then activation fails with a generic error.
- **Tasks:** provider-neutral `EmailSender` port + dev adapter (logs to local mailbox, never to stdout in prod); `POST /auth/register`, `POST /auth/verify-email`; enumeration-safe responses and timing; rate limits per IP and per address (Redis, fail closed); seed `student` role and permissions migration; contract tests; registration threat-model review.
- **Dependencies:** TD-2, E0-4 (lifetimes), E0-1 (security review) · **Priority:** P1 · **Complexity:** L · **Risk:** High · **Effort:** 5 d
- **Delivered (#50):** endpoints, `EmailSender` port with dev mailbox adapter, Redis limits that fail closed, `student` role seed (migration 0005), contract and DB tests, [draft threat model](docs/security/registration-threat-model.md). Policy values are placeholders in config.
- **Follow-ups:** production email adapter (needs provider, E0-4); "you already have an account" notice; decide whether reissue revokes earlier links; `trust proxy` for the hosting topology (E0-5); web sign-up and verify pages (part of TS-4/web auth work).

### Feature E2.F2 — Sign-in and sessions

**Story ID-2 — Done for development (#52; production needs E0-1 review and E0-4 values):** *As a student, I want to sign in and stay signed in on my device.*
- **AC:** Given valid credentials, a session with access token and refresh token is created; invalid credentials return the same error and similar timing as unknown accounts; locked/disabled accounts cannot sign in.
- **Tasks:** choose access-token format (ADR: opaque vs. signed JWT); `POST /auth/login`; auth guard that resolves the actor server-side; `GET /me`; secure cookie (web) and SecureStore (mobile) storage design.
- **Dependencies:** ID-1 · **Priority:** P1 · **Complexity:** L · **Risk:** High · **Effort:** 4 d
- **Delivered (#52):** [ADR 0006](docs/decisions/0006-opaque-access-tokens.md) opaque access tokens; migration 0006; `POST /auth/login`; `AccessTokenGuard`; `GET /auth/me`; per-IP and per-address login limits; scrypt concurrency cap; contract and DB tests; threat model updated.
- **Follow-ups:** web cookie transport for refresh tokens and mobile SecureStore wiring (with the client auth work); `PATCH /me`; `last_used_at` updates; ID-3 refresh rotation.

**Story ID-3 — Done for development (#54; production needs E0-1 review and E0-4 values):** *As a student, I want to see and revoke my sessions.*
- **AC:** (REQ-001 AC-3) I can list and revoke only my own sessions; a revoked or rotated refresh token cannot be used; reuse of a rotated token revokes the whole family.
- **Tasks:** `POST /auth/refresh` with rotation and replay detection on `family_id`; `POST /auth/logout`; `GET/DELETE /me/sessions`; cross-user negative tests.
- **Dependencies:** ID-2 · **Priority:** P1 · **Complexity:** M · **Risk:** High · **Effort:** 3 d
- **Delivered (#54):** `POST /auth/refresh` (rotation, family revocation on reuse, fixed absolute expiry), `POST /auth/logout`, `GET /me/sessions`, `DELETE /me/sessions/{sessionId}`, unit, contract and DB tests including cross-user denial and a concurrent-refresh race.
- **Follow-ups:** decide on a short reuse grace period for flaky mobile networks (today a double refresh revokes the session); security-event table and alerting for reuse (with AZ-1 audit); device names on sessions.

**Story ID-4:** *As a student, I want to reset a forgotten password.*
- **AC:** (REQ-001 AC-2) Enumeration-resistant request; single-use expiring token; all sessions revoked on reset.
- **Tasks:** `password_reset_challenge` migration; endpoints; email template; tests.
- **Dependencies:** ID-1 · **Priority:** P1 · **Complexity:** M · **Risk:** High · **Effort:** 2.5 d

### Feature E2.F3 — Authorization and audit

**Story AZ-1 — Done for development (#56, merged):** *As a super administrator, I want privileged actions audited.* (US-09, REQ-008 AC-3)
- **Tasks:** append-only `audit_event` table; audit writer used in same transaction; redaction rules; tests asserting no secrets. · **P1 · M · Medium · 2 d**
- **Delivered (#56):** migration 0008 `audit_event` (append-only by trigger, including `TRUNCATE`; no foreign key to users so the trail outlives account erasure; 4 KB details cap); `recordAudit(client, event)` in `src/platform/audit.ts` on the caller's transaction with the request's correlation ID; redaction of secret-looking keys plus size, depth and length bounds; events for every exam administration change, question draft create/update and the `student` role grant at email verification; unit and DB tests including rollback (a failed publish leaves no event) and a no-credentials scan.
- **Follow-ups:** `GET /admin/audit-events` with an `audit.read` permission; audit for future role grants/revocations (AZ-2) and user disablement (question review/publish audit done in CT-3, #59); security events such as refresh-token reuse; retention period (E0 privacy decision); restricting the runtime DB role to `INSERT` only on `audit_event` (AZ-3).

**Story AZ-2:** Permission and role seeding with exam-scoped admin grants; admin endpoint to grant/revoke (audited). · **P1 · M · High · 2 d**

**Story AZ-3:** Non-owner runtime DB role, migration role, and RLS on student-owned tables with cross-owner negative tests (REQ-008 AC-2). · **P1 · L · High · 3 d**

---

## E3 — Exam and question content (REQ-002) — Iteration 1

**Story CT-1 — Done for development (#55, merged; admin routes need `AUTH_ENABLED`, so production waits on E0-1/E0-4):** *As a content administrator, I want to configure the NEET exam, subjects, chapters and topics.*
- **AC:** Draft exam version with node tree can be created and edited; publishing makes it immutable (trigger already enforces); only exam-scoped admins may do so.
- **Tasks:** exam-catalog service and admin endpoints; public `GET /exams`, `/exams/{id}/curriculum`; capability registry stub (ADR-0002). · **P1 · L · Medium · 4 d**
- **Delivered (#55):** migration 0007 (permissions `exam.configure`/`exam.publish`, roles `exam_administrator`/`exam_publisher`, one draft per exam); `ExamCatalog` with per-request grant checks (global or exam-scoped); `/admin/exams` create, draft versions (copy forward), version edit, node add/edit/delete, publish; public `GET /exams`, `/exams/{id}`, `/exams/{id}/curriculum`; capability registry stub (node types `subject`/`chapter`/`topic`, question type `single-choice`); unit, contract and DB tests including grant scoping and a concurrent-draft race.
- **Decisions to confirm:** a global grant counts for exam permissions (needed to create an exam); exams outside your grants answer 404; nodes cannot be moved between parents; publication is logged, not yet audited. ADR 0002 is still Proposed.
- **Follow-ups:** audit events for publish and draft edits (done in AZ-1, #56); grant endpoints (AZ-2); scoring and test-template config with TS-1; admin screens (CT-4); real NEET syllabus data (needs the content owner).

**Story CT-2:** *As an author, I want to create and edit single-choice question drafts through the admin API.*
- **AC:** Existing repository exposed via `POST /admin/questions`, `PATCH /admin/questions/{id}/draft`; actor from auth only; topic mapping to `exam_node`; answer key never returned to students.
- **Tasks:** controllers, DTO validation, taxonomy mapping migration, audit events. · **Dependencies:** ID-2, AZ-1, CT-1 · **P1 · M · Medium · 3 d**
- **Status:** Done for development (#57, merged; admin routes need `AUTH_ENABLED`).
- **Delivered (#57):** migration 0009 (seeded `question.author` permission and `question_author` role; optional `question_version.topic_node_id` with a trigger that keeps it inside the question's exam); `/admin/questions` list (no keys), create, read (with key, authors only) and revision-checked edit; topics must be `topic` nodes of the exam's newest published curriculum; strict input bounds; stable codes unique per exam (409); audited; unit, contract and DB tests including cross-exam topics and outsiders.
- **Decisions to confirm:** one topic per question; only `topic` nodes (not chapters or subjects); topics come from the newest published curriculum, so a draft mapped to an older version stays mapped until edited; the list shows the newest 100 (pagination with CT-4).
- **Follow-ups:** pagination and search (CT-4); re-mapping drafts when a new curriculum version is published; explanations and assets (later CT stories); stem/option rich text and media policy.

**Story CT-3:** *As a reviewer, I want to approve drafts independently and publish them.* (US-07, REQ-002 AC-4)
- **Tasks:** extend `question_version.status` (`in_review`, `published`, `retired`) via new migration; immutability trigger; separation of duties; publish endpoint. · **P1 · L · High · 4 d**
- **Status:** Done for development (#59, merged; admin routes need `AUTH_ENABLED`).
- **Delivered (#59):** migration 0010 (permissions `question.review`, `question.publish`, `question.retire`; roles `question_reviewer` and `question_publisher`; statuses `draft → in_review → approved → published → retired` with `in_review`/`approved → draft`; append-only `question_review` table; a trigger that freezes content, answer key and revision outside `draft`, allows only those transitions, and makes retired rows immutable; at most one published version per question). `QuestionWorkflow` and routes `POST /admin/questions/{id}/submit`, `/withdraw`, `/reviews` (approve or reject with a reason), `/publish`, `/retire` and `GET /admin/questions/{id}/reviews`; every step checks the stated `revision` where relevant, locks the row, needs an exam-scoped grant and writes an audit row (the reason stays in `question_review`, not in audit details). Separation of duties: whoever created, last edited or submitted the version cannot review it (`409 self-review`). Reviewers and publishers can read questions and the review history; the list gains a `status` filter. Unit, contract and DB tests, including self-review, stale revisions, wrong roles, outsiders and trigger checks.
- **Decisions to confirm:** a publisher may publish a question they authored, as long as someone else approved it; a rejection sends the version back to `draft` (the author edits the same version); retiring needs `question.retire`, which `question_publisher` holds; reviewers and publishers see the answer key in the question view.
- **Follow-ups:** starting a new version from a published question (edit after publish); the student read path for published questions (TS-1); review queue screens (CT-4); notifying authors of rejections.

**Story CT-4:** Admin web screens for exam and question CRUD (Iteration 1 "admin exam and question CRUD"). · **P1 · L · Medium · 5 d**

**Story CT-5:** Question import (CSV/Excel/JSON) with row errors and atomic commit (US-06, REQ-002 AC-3). Requires approved import schema. · **P1 (Iteration 2) · L · Medium · 5 d**

**Story CT-6:** Additional question types as registered capabilities: multi-correct, assertion-reason, numerical with tolerance policy (Iteration 2). · **P1 · L · Medium · 5 d**

**Story CT-7:** PYQ provenance fields and filters (REQ-004 AC-1, Iteration 3). · **P1 · M · Medium · 3 d**

---

## E4 — Test delivery and scoring (REQ-003) — Iteration 1

**Story TS-1:** *As a student, I want to start a full mock or subject test.*
- **AC:** (REQ-003 AC-1, AC-2) Server creates a deterministic snapshot from a published template; insufficient questions returns an explicit shortage error.
- **Tasks:** `test_template`, `test_instance`, `test_item` migrations; generation service; `POST /tests`, `GET /tests/{id}` without answer keys. · **P1 · L · Medium · 4 d**
- **Status:** Done for development (#60, merged; routes need `AUTH_ENABLED`).
- **Delivered (#60):** migration 0011 adds `test_template` and versioned `test_template_version` (title, `full` or `subject` mode, duration, marks for correct and incorrect answers, sections of `{subjectCode, questionCount}`; one draft per template; published versions immutable by trigger), plus `test` and `test_item` snapshots (append-only by trigger; items must be published question versions). `/admin/test-templates` list, create, read, edit draft, start a new draft and publish (exam permissions; publishing checks every section against the subjects of the exam's newest published curriculum). Students: `GET /test-templates?examId=`, `POST /tests {templateId}` with an optional `Idempotency-Key` (a retry returns the same test with 200), `GET /tests/{id}` (owner only, no answer keys). Selection takes published single-choice questions under each subject, ordered by `md5(seed || question_version_id)` with a stored random seed, so the snapshot can be reproduced; selected rows are share-locked so they cannot be retired mid-generation; a shortage answers `409 insufficient-questions` per section and stores nothing. Generation and template changes are audited. Unit, contract and DB tests.
- **Decisions to confirm:** any signed-in active user may generate tests (entitlements are an open question in REQ-003); templates use the exam permissions (`exam.configure` edits, `exam.publish` publishes) instead of new ones; one mark scheme per template (no per-section or per-question marks); questions are drawn by subject only (no chapter, topic or difficulty rules yet); no limit on how many tests a user may generate; ADR 0003 (immutable snapshots) is implemented but still Proposed.
- **Follow-ups:** attempts and deadlines (TS-2); scoring (TS-3); `GET /tests` history; difficulty, chapter and PYQ rules (needs content metadata); per-user generation limits; entitlement checks once the policy exists; template admin screens (CT-4).

**Story TS-2:** *As a student, I want my answers saved as I go and restored after a network drop.* (US-02, REQ-003 AC-3)
- **Tasks:** `attempt`, `attempt_response` migrations; `POST /tests/{id}/attempts`, `PUT …/responses/{qv}` with idempotency key and revision; server deadline enforcement. · **P1 · L · High · 4 d**
- **Status:** Done for development (#61, merged; routes need `AUTH_ENABLED`). **Placeholder rules (not decided by the Product Owner):** one attempt per test; no pause, the deadline is fixed at start plus the test's duration; saves are accepted up to 15 seconds after the deadline.
- **Delivered (#61):** migration 0012 adds `attempt` (one per test, owner must be the test's owner by foreign key, timing immutable, never deleted) and `attempt_response` (current answer per question with revision, last `Idempotency-Key` and request hash; a foreign key keeps the question inside the test; a trigger refuses saves after the deadline plus grace, non-sequential revisions and deletes). `POST /tests/{id}/attempts` starts the attempt (201) or returns the existing one (200) with `startedAt`, `deadlineAt` and `serverTime`. `PUT /attempts/{id}/responses/{questionVersionId}` with a required `Idempotency-Key` and `{expectedRevision, answer: {selectedOptionId} | null, markedForReview}`: the same retry returns the stored answer (`replayed: true`, even after the deadline), the same key with a different body is `409 idempotency-key-reused`, a stale revision is `409 revision-conflict` with the current revision, late saves are `409 attempt-expired`, unknown options are `422`. `GET /attempts/{id}` restores every saved answer and reports `expired` from the server clock. All attempt responses are `Cache-Control: no-store`. Attempt start is audited (answer saves are not). Unit, contract and DB tests.
- **Decisions to confirm:** the placeholder rules above; answer saves are not audited (they are student data, not privileged actions); only the most recent `Idempotency-Key` per question is remembered, so an older retry after a newer save gets `revision-conflict`; the server reports `expired` but nothing is auto-submitted until TS-3.
- **Follow-ups:** submit and scoring (TS-3, including what happens to expired attempts); pause/resume and attempt limits once decided; `visited` flags and offline operation logs (REQ-006); per-user rate limits on saves.

**Story TS-3:** *As a student, I want to submit and get a reliable score.* (REQ-003 AC-4)
- **Tasks:** idempotent submit; versioned deterministic scorer (port web preview rules into server capability scorers); `attempt_result`; result and review endpoints with policy-gated answer keys (REQ-008 AC-4). · **P1 · L · High · 4 d**
- **Status:** Done for development (#62; routes need `AUTH_ENABLED`). **Placeholder rules (not decided by the Product Owner):** accuracy is a whole percent rounded half up (as in the web preview); an expired attempt is submitted with reason `expired` when the student submits or opens the result; answers and keys can be reviewed as soon as the attempt is submitted.
- **Delivered (#62):** migration 0013 adds `submitted` to attempts (`submitted_at`, `submit_reason` `student`/`expired`; a submitted attempt is final) and the append-only `attempt_result` and `attempt_item_score` tables. A pure, versioned scorer (`single-choice-v1`, `scoring.ts`) awards each item's marks, deducts negative marks for wrong answers, counts skips and breaks results down by section; accuracy uses integers only. `POST /attempts/{id}/submit` scores once inside the submit transaction from the stored snapshot and answer keys and returns the result; repeats return the stored result (`replayed: true`). `GET /attempts/{id}/result` returns it (`409 attempt-in-progress` while open; an expired attempt is submitted on the spot). `GET /attempts/{id}/review` gives each question with the student's answer, the correct option, the outcome and the marks, only after submission. Saves after submission answer `409 attempt-submitted`. Time taken stops at the deadline. Submission is audited with score and scoring version. Unit, contract and DB tests.
- **Decisions to confirm:** the placeholder rules above; negative marks can make a total score below zero; scores are not normalised or ranked; a result can never be recalculated in place (a future recalculation must be a new audited record, ADR 0003).
- **Follow-ups:** recalculation workflow with audit; scheduled auto-submit of expired attempts (today it happens lazily); explanations in review (later CT story); analytics events for scored attempts (REQ-005); more question types need their own scorers (CT-6).

**Story TS-4:** Web: replace synthetic player data source with API client while keeping the tested `practice-model` UI logic; sign-in pages; persistent dashboard stats (REQ-005 Iteration 1). · **P1 · L · Medium · 6 d**

**Story TS-5:** Critical-journey E2E test (register → sign in → take test → result) with Playwright in CI. · **P1 · M · Medium · 2 d**

---

## E5 — Iterations 2–3 completion (P1)

| ID | Feature | Source | Notes | Cx | Effort |
|---|---|---|---|---|---|
| IT2-1 | Server timer/auto-submit, palette, mark-for-review persisted | §1.6 P2 | UI exists in preview | M | 3 d |
| IT2-2 | Account-backed bookmarks and collections | REQ-007 AC-1 | Ownership/RLS tests | M | 3 d |
| IT2-3 | Subject/topic analysis per attempt | REQ-005 | **Write acceptance criteria first** | M | 3 d |
| IT3-1 | Wrong-question and revision modes | §1.6 P3 | **Write acceptance criteria first** | M | 3 d |
| IT3-2 | Result review with explanation and persistent notes | §1.6 P3 | **Write acceptance criteria first** | M | 3 d |
| QA-1 | Accessibility checks (axe + keyboard) on student journey | REQ-009 AC-4 | | M | 2 d |
| QA-2 | Load test of test start/submit spike | REQ-009 AC-1 | Needs E0-6 forecast | M | 2 d |
| OPS-1 | Staging deployment, backup/restore drill, runbooks | REQ-009 AC-3 | Needs E0-5 | L | 5 d |

## E6 — Mobile (P1/P2)

| ID | Feature | Notes | Priority | Effort |
|---|---|---|---|---|
| MB-1 (audit) | Split `StandalonePracticeApp.tsx` (905 lines) into screens with a navigation library (Expo Router per `docs/02` §14) | Prerequisite for auth screens | P1 | 2 d |
| MB-2 | Mobile auth screens and API client (Iteration 0 "mobile auth-screen foundations") | After ID-2 | P1 | 3 d |
| MB-3 | Device verification of SQLCipher, restart survival, backup exclusion (REQ-006 AC-4) | Device test plan | P1 | 2 d |
| MB-4 | Encrypted cloud-drive backup (REQ-006 AC-5) | | P2 | 5 d |
| MB-5 | Server offline packs and sync (Iteration 7, REQ-006 AC-2/3) | `docs/06` §25 | P2 | 10 d+ |

## E7 — Later iterations (P2) and future (P3)

| Epic | Iteration | Requirement | First step |
|---|---|---|---|
| Analytics trends and readiness | 4 | REQ-005 AC-1–3 | Aggregation design over `attempt_result` |
| AI tutor | 5 | REQ-006 AC-1 | Provider ADR, data-processing terms, AC for post-test coaching |
| Adaptive and non-repeat tests | 6 | REQ-004 AC-2–3 | Selection policy versioning |
| Question-quality analytics | 8 | REQ-007 AC-2–3 | Usage metrics projection |
| Notifications, leaderboards, gamification | 9 | REQ-007 AC-4 | Write AC and privacy/eligibility rules |
| Forum, parent/mentor, institute, multi-tenant, spaced repetition, study planner | 10–15 | REQ-010 | Not scheduled |

## Effort roll-up (engineering only)

| Window | Scope | Estimate |
|---|---|---|
| Foundation completion | E1 (P0/P1 items) | ~9 d |
| Iteration 1 (MVP Alpha) | E2 + E3 CT-1–CT-4 + E4 | ~58 d |
| Iterations 2–3 | CT-5–CT-7, E5, MB-1–MB-3 | ~44 d |

Estimates assume one engineer and exclude decision lead time in E0, which is the critical path for any real-user launch.
