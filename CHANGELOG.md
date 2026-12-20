# Changelog

All notable changes to AspirIQ. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/). No version has been released yet; all components are at `0.1.0`. Entries before 2026-12-11 were reconstructed from merged pull requests.

## [Unreleased]

### Changed
- API: `GET /admin/questions` and `GET /admin/questions/{id}` also allow exam-scoped reviewers and publishers, and the list takes a `status` filter; editing a question that is not a draft answers `409 invalid-status` (#59).
- API: `FieldReader` and `isUuid` moved to `src/platform/request-body.ts` for reuse (#57).
- API: exam publication is now recorded in `audit_event` instead of a log line (#56).
- API: the strict request-body helpers (`readBody`, `validationError`) moved from the auth controller to `src/platform/request-body.ts` so features share them (#55).
- DB: migration `0007` allows at most one draft version per exam (#55, backlog CT-1).
- API: `npm run test:db` runs test files one at a time, because they share a database and one test changes the seeded `student` role (#54).
- API: `/health/ready` 503 responses now use code `service-unavailable` instead of `internal-error` (#48, backlog OBS-3).
- Web: dev dependencies pinned to exact versions (`@types/node` 20.19.43, `@types/react` 19.3.3, `@types/react-dom` 19.3.0, `eslint` 10.16.0, `typescript` 5.9.3), matching the lockfile (#47, backlog TD-6).
- Containers: API base image pinned to `node:24.16.0-alpine` by digest and Compose Redis to `redis:7.4.12-alpine` by digest (#47, backlog TD-7).
- API: one Nest composition root. `PlatformModule` provides validated config and a single shared `pg.Pool`; `IdentityModule` and `QuestionBankModule` register the services as providers; readiness uses the shared pool (#46, backlog TD-2).
- API: configuration is validated at startup and errors name the key, never the value; new `DATABASE_POOL_MAX` setting (#46, backlog TD-3).
- API: features moved to `src/features/identity/` and `src/features/question-bank/` with a `feature.md` each; ADR 0005 records the layout (#45, backlog TD-1).
- Mobile: Expo SDK 58 patch releases (expo 58.1.2, expo-file-system 58.0.17, expo-secure-store 58.0.4, expo-status-bar 58.0.6, react-native 0.88.2) so CI's `expo install --check` passes (#43); then expo 58.1.3, expo-file-system 58.0.18, expo-sqlite 58.0.19 (#44); then expo 58.1.4 (#58).

### Added
- API: submission, scoring and review (#62, backlog TS-3), behind `AUTH_ENABLED` (development only). Migration `0013` adds submitted attempts and append-only `attempt_result`/`attempt_item_score`. Versioned server scorer `single-choice-v1` (marks, negative marks, skips, accuracy, section breakdown, time taken). `POST /attempts/{id}/submit` (idempotent), `GET /attempts/{id}/result` and `GET /attempts/{id}/review` (answer keys only after submission). Placeholder rules: whole-percent accuracy rounded half up; expired attempts are submitted when the result is opened.
- API: test attempts and saved answers (#61, backlog TS-2), behind `AUTH_ENABLED` (development only). Migration `0012` adds `attempt` and `attempt_response`. `POST /tests/{id}/attempts` (start or resume), `GET /attempts/{id}` and `PUT /attempts/{id}/responses/{questionVersionId}` with a required `Idempotency-Key`, revision checks and a server-enforced deadline. Placeholder rules: one attempt per test, no pause, 15-second save grace.
- API: test templates and test generation (#60, backlog TS-1), behind `AUTH_ENABLED` (development only). Migration `0011` adds versioned `test_template`s (immutable once published) and append-only `test`/`test_item` snapshots of published questions. `/admin/test-templates` (create, edit draft, new draft, publish), `GET /test-templates`, `POST /tests` (seeded, reproducible selection; optional `Idempotency-Key`; `409 insufficient-questions` with per-subject shortfalls) and `GET /tests/{id}` (owner only, no answer keys).
- API: question review and publication (#59, backlog CT-3), behind `AUTH_ENABLED` (development only). Migration `0010` adds statuses `in_review`, `approved`, `published`, `retired`, the append-only `question_review` table, a trigger that freezes non-draft content and enforces the transitions, and the roles `question_reviewer` and `question_publisher`. New routes `submit`, `withdraw`, `reviews` (GET and POST), `publish` and `retire` under `/admin/questions/{id}`; reviewers cannot review their own work; every step is audited.
- API: question drafts admin API (#57, backlog CT-2), behind `AUTH_ENABLED` (development only). `GET /admin/questions` (no answer keys), `POST /admin/questions`, `GET /admin/questions/{id}` and revision-checked `PATCH /admin/questions/{id}/draft`, for exam-scoped `question.author` grants. Optional mapping to a published curriculum topic. Migration `0009` seeds the `question_author` role and adds `question_version.topic_node_id`.
- API: append-only audit trail (#56, backlog AZ-1). Migration `0008` adds `audit_event` (update, delete and truncate blocked). `recordAudit` writes in the same transaction as the change, with the request's correlation ID and redacted details. Exam administration, question draft create/update and the `student` role grant at verification are audited.
- API: exam catalog (#55, backlog CT-1). Public `GET /exams`, `GET /exams/{examId}` and `GET /exams/{examId}/curriculum` serve the newest published version of each active exam. Behind `AUTH_ENABLED` (development only), `/admin/exams` creates exams, starts draft versions, edits curricula (subject → chapter → topic) and publishes, checked against global or exam-scoped `exam.configure` / `exam.publish` grants. Migration `0007` seeds those permissions and the `exam_administrator` and `exam_publisher` roles. Capability registry stub for ADR 0002.
- API: `POST /auth/refresh` (rotation; reusing a used token revokes the session), `POST /auth/logout`, `GET /me/sessions` and `DELETE /me/sessions/{sessionId}` behind `AUTH_ENABLED` (development only) (#54, backlog ID-3).
- API: `POST /auth/login` and `GET /auth/me` behind `AUTH_ENABLED` (development only): opaque access tokens hashed on the session (ADR 0006, migration 0006), same 401 for every failed sign-in, per-IP and per-address limits, password-hash concurrency cap, bearer-token guard (#52, backlog ID-2).
- API: `POST /auth/register` and `POST /auth/verify-email` behind `AUTH_ENABLED` (development only): enumeration-safe responses, Redis rate limits per IP and per address that fail closed, `EmailSender` port with a file-based dev mailbox, placeholder auth policy in config, migration `0005` seeding the `student` role, draft threat model (#50, backlog ID-1).
- API: JSON request logs with method, route template, status, duration and correlation ID; `X-Request-Id` accepted (when safe) and returned on every response (#48, backlog OBS-1).
- API: error codes `unauthorized`, `forbidden`, `conflict`, `validation-error`, `rate-limited`, `service-unavailable`, and `ApiError` for endpoint-specific codes with field `details` (#48, backlog OBS-3).
- Takeover audit and project knowledge base: `docs/takeover/`, `PROJECT_OVERVIEW.md`, `ARCHITECTURE.md`, `SYSTEM_DESIGN.md`, `DATABASE_DESIGN.md`, `API_DOCUMENTATION.md`, `SETUP_GUIDE.md`, `DEPLOYMENT_GUIDE.md`, `TESTING_GUIDE.md`, `SECURITY_GUIDE.md`, `CONTRIBUTING.md`, `CODING_STANDARDS.md`, `BACKLOG.md`, `ROADMAP.md`, `CHANGELOG.md`, `RELEASE_NOTES.md`, `TECHNICAL_DEBT_REGISTER.md`, `RISK_REGISTER.md`, `ADR_DECISION_LOG.md`, `HANDOVER_DOCUMENT.md`, `PROJECT_STATUS_REPORT.md`, `SESSION_HANDOVER_REPORT.md` (#42).

## 2026-12-08

### Added (API — identity and content foundations, internal only)
- Atomic password session creation with a hashed refresh credential (#41).
- Internal password authentication check with dummy-hash timing protection (#40).
- Secure pending-account verification: the token holder sets credentials (#39).
- Transactional pending registration (#38).
- Single-use email-verification challenges, migration `0004` (#37).
- Exam-scoped `question.author` access checks for drafts (#36).
- Transactional single-choice draft storage with revision checks, migration `0003` (#35).
- Single-choice question validation (#34).

### Added (Web — synthetic practice preview)
- Notes on sample question review (#33); sample answers, explanations and retries (#32).
- Subject (#30) and topic (#31) breakdowns of sample results.
- Numerical (#29), assertion-reason (#28) and multi-correct (#27) preview questions.
- Session-only bookmarks (#26), countdown with auto-submit (#25), question palette (#24).
- In-session dashboard metrics (#23); local sample-practice flow (#22).
- Responsive web foundation and web CI checks (#21).

### Added (Platform)
- PostgreSQL readiness probe at `/api/v1/health/ready` (#20).

## 2026-12-07

### Added
- Local Docker Compose environment with PostgreSQL, Redis and the API (#19).
- Password identity and RBAC schema, migration `0002` (#18).
- Student practice dashboard flow (#17).
- Prioritized product roadmap, Iterations 0–15 (#16).
- Offline standalone mobile practice flow (#15).

## 2026-12-05

### Added
- Mobile reviewed-document import safeguards (#14), synthetic question storage (#13), standalone single-choice scoring (#12), encrypted storage bootstrap (#11), content eligibility policy (#10).
- CI runner routing, optional run-order gate and bundled self-hosted jobs (#9).
- Expo mobile preview and Android preview APK workflow (#7).

### Fixed
- Android adaptive launcher icon cropping (#8).

## 2026-12-04

### Added
- Standalone mobile practice and source-review requirements (#6).
- PostgreSQL exam catalog, migration `0001` (#4).
- NestJS API foundation and initial CI checks (#3).
- Experience, learning-engine and operations designs (#2).
- Design baseline: product requirements, architecture, API contract, ADRs 0001–0004 (#1).

### Fixed
- PostgreSQL service port context in CI (#5).
