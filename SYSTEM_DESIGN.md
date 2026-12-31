# AspirIQ System Design (as built)

**Status:** Describes how the implemented code works at `e20bedb` (2026-12-11). The target low-level design is in [`docs/02-system-architecture-and-data.md` §9](docs/02-system-architecture-and-data.md#9-low-level-design); architecture overview in [`ARCHITECTURE.md`](ARCHITECTURE.md); schema in [`DATABASE_DESIGN.md`](DATABASE_DESIGN.md).

## 1. API runtime

- `createApp()` (`apps/api/src/main.ts`) first validates configuration with `loadConfig()` (`src/platform/config.ts`), then calls `assertProductionAuthDisabled()`, which throws if `NODE_ENV=production` and `AUTH_ENABLED=true`. It then creates the Nest app, sets the `api/v1` prefix, installs `HttpExceptionFilter`, and mounts Swagger UI at `/api/docs` with JSON at `/api/docs/openapi.json`.
- Configuration: `PORT` 1–65535 (default 3000), `DATABASE_URL` (postgres URL naming a database, optional), `DATABASE_POOL_MAX` 1–100 (default 10), `NODE_ENV` development/test/production, `AUTH_ENABLED` true/false. `ConfigError` names the key, never the value. The config object is frozen and provided as `APP_CONFIG`. The server binds `0.0.0.0`.
- Composition root: `AppModule` imports the global `PlatformModule` (provides `APP_CONFIG` and `Database`), `IdentityModule` (`Registration`, `EmailVerification`, `PasswordAuthentication`) and `QuestionBankModule` (`QuestionDraftRepository`). Feature services are built by factories from `Database.pool`, so the process holds exactly one `pg.Pool` (5 s connect timeout, 30 s idle timeout), which Nest closes on shutdown. Without `DATABASE_URL`, `Database.pool` is a stub whose `query`/`connect` reject with `DatabaseUnavailableError`, so the app still starts for liveness and docs.
- Request context (`src/platform/request-context.ts`): Express middleware takes a safe inbound `X-Request-Id` (8–128 characters from `[A-Za-z0-9._:-]`) or generates a UUID, stores it on the request, echoes it in the `X-Request-Id` response header, and on finish writes one JSON line to stdout: `time`, `level` (`error` for 5xx, else `info`), `msg:"request"`, `method`, `route` (the route template, never the raw URL or query string), `status`, `durationMs`, `correlationId`. Nest's own info logs are off; errors and warnings remain.
- `HttpExceptionFilter` catches everything, reuses the request's correlation ID, maps status to a stable code and fixed message (401 `unauthorized`, 403 `forbidden`, 404 `not-found`, 409 `conflict`, 422 `validation-error`, 429 `rate-limited`, 503 `service-unavailable`, other 5xx `internal-error`, other 4xx `request-error`), and honours `ApiError` for specific codes with `details`. For 5xx it logs a JSON line with the exception class name and correlation ID only, never the message.
- `DatabaseReadinessService` uses the shared pool and runs `SELECT 1` with a 1 s query timeout; `/health/ready` returns 503 if `DATABASE_URL` is unset or the query fails.

- Public registration (ID-1, development only): `AuthController` (`src/features/identity/auth.controller.ts`) answers 404 unless `AUTH_ENABLED=true`. `register` checks the per-IP limit, validates `{email}`, checks the per-address limit, starts `PublicRegistration` in the background and returns 202. The background flow creates a pending account (or, on a unique-email conflict, reissues a challenge for a pending account, or does nothing for an active one) and sends the token through the `EMAIL_SENDER` port. `verify-email` checks the per-IP limit first, validates the body, then calls `EmailVerification.verify`. Limits use `RedisRateLimiter` (fixed window: `INCR`, `EXPIRE NX`, `TTL` in one `MULTI`; keys are SHA-256 of the identifier) and fail closed with 503 when Redis is missing or down. `DatabaseUnavailableError` maps to 503. Placeholder policy values come from `AppConfig.auth`.

- Sign-in (ID-2, development only): `login` checks the per-IP limit, validates `{email,password}`, checks the per-address limit, then runs `PasswordAuthentication.createSession(email, password, sessionTtl, accessTtl)` inside `HashLimiter` (default 4 concurrent, 16 queued, else 503). The session row stores SHA-256 hashes of a refresh token and an opaque access token (`access_hash`, `access_expires_at`, migration 0006). `AccessTokenGuard` reads `Authorization: Bearer`, and `AccessTokens.resolve` accepts only an unrevoked, unexpired session of an active, verified user; the actor is set on the request. `GET /auth/me` returns profile and role codes. `verify-email` also runs under the hash limiter.

- Sessions (ID-3, development only): a user-visible session is an `auth_session.family_id`. `Sessions.refresh` locks the row by refresh hash (`FOR UPDATE`); a revoked row means reuse, so it revokes every live row in the family, commits and rejects; an expired session or inactive user is rejected; otherwise it revokes the row and inserts a new row in the same family with the same `expires_at`, new refresh and access hashes, and `access_expires_at = LEAST(now + access TTL, expires_at)`. `POST /auth/logout` and `DELETE /me/sessions/{id}` revoke live rows of one family for the acting user only; `GET /me/sessions` lists live rows with the family's first `created_at`. The actor carries `familyId` so the current session is marked.

- Exam catalog (CT-1): `ExamCatalog` (`src/features/exam-catalog/exam-catalog.ts`) runs each admin change in one transaction that first checks the actor's `exam.configure` or `exam.publish` grant (global or scoped to the exam, rows locked `FOR SHARE`), then locks the draft `exam_version` row `FOR UPDATE`. Node inserts check the registered parent type (`subject` → `chapter` → `topic`). A new draft copies the latest version and its tree in one `INSERT ... SELECT` with fresh IDs; the `exam_version_one_draft` index turns a concurrent second draft into `409 draft-exists`. Publish validates config and the presence of a subject, then sets `published` (the 0001 triggers make it immutable) and the exam `active`. `GET /exams*` read only the newest published version of active exams.

- Question drafts (CT-2): `/admin/questions` parses bodies strictly (`readDraft`: size bounds, option ID pattern, then the single-choice validator) and calls `QuestionDraftRepository`. Each write checks the exam-scoped `question.author` grant inside its transaction; an optional `topicNodeId` must be a `topic` of the exam's newest published curriculum (checked in the transaction, and a trigger refuses cross-exam nodes). `PATCH .../draft` resolves the question's draft version, then updates only if `revision` matches. Reads re-check the grant against the stored exam. The draft view returns the answer key to authors; the list never does.
- Question review (CT-3): `QuestionWorkflow` moves the newest version through `draft → in_review → approved → published → retired` (withdraw or reject returns it to `draft`). Each step runs in one transaction: find the exam, check the exam-scoped permission (`question.author` to submit/withdraw, `question.review`, `question.publish`, `question.retire`), lock the version `FOR UPDATE` and the question `FOR SHARE`, check the expected status and `revision`, update, and write an audit row. A reviewer who created, last edited or submitted the version is refused (`self-review`). Reviews go to the append-only `question_review` table. The database trigger repeats the transition rules and freezes non-draft content, so a bug in the service cannot change a published question.
- Test generation (TS-1): `POST /tests` runs one transaction. It checks the user is active, returns the earlier test when the `Idempotency-Key` was already used for the same template, loads the newest published template version and the exam's newest published curriculum, draws a random seed, and for each section selects published single-choice questions whose topic sits under that subject code, ordered by `md5(seed || id)` with `FOR SHARE` so they cannot be retired before commit. If any section is short, it raises `insufficient-questions` with every short section and stores nothing. Otherwise it inserts `test` and `test_item` rows with a snapshot hash and an audit row. A concurrent retry with the same key loses on the unique index and returns the winner's test.
- Attempts (TS-2): starting inserts the attempt with `deadline_at = clock_timestamp() + duration` (`ON CONFLICT (test_id)` returns the existing one, so a second device resumes rather than restarts). A save locks the attempt row `FOR UPDATE`, which serialises one student's saves, then the response row. Order of checks: same `Idempotency-Key` → replay or `idempotency-key-reused`; past deadline + 15 s → `attempt-expired`; `expectedRevision` differs → `revision-conflict` with the current revision; option not in the question → `422`; then insert at revision 1 or update to revision + 1. The database trigger repeats the deadline and revision rules. Placeholder rules (one attempt, no pause, 15 s grace) are flagged in the backlog.
- Scoring (TS-3): submit locks the attempt `FOR UPDATE`; if it is already submitted it returns the stored result. Otherwise, in the same transaction, it reads the test items with their answer keys and the saved answers, runs the pure scorer (`scoring.ts`, version `single-choice-v1`), marks the attempt `submitted` (reason `expired` when past the deadline plus grace), writes `attempt_result` and `attempt_item_score`, and audits. A failure rolls everything back, so a result is never half-written. Reading the result of an expired open attempt submits it the same way (placeholder rule). Review joins item scores with keys and is refused until submission.

- Audit (AZ-1): privileged writes call `recordAudit(client, event)` as the last step of their own transaction, so an event exists exactly when the change commits. The correlation ID comes from an `AsyncLocalStorage` set by the request-context middleware. Details pass through `redactDetails` (secret-looking keys replaced, strings, arrays, depth and total size bounded). Audited today: every exam administration change, question draft create/update, and the `student` role grant at verification.

## 2. Transactions and concurrency

All multi-statement writes use `withTransaction(pool, work)` (`src/platform/transaction.ts`): `BEGIN` → work → `COMMIT`, or `ROLLBACK` on error. If rollback itself fails, the connection is destroyed rather than returned to the pool, and both errors are raised as an `AggregateError`.

Consistency relies on PostgreSQL row locks taken inside those transactions:

| Operation | Locks |
|---|---|
| Issue/reissue verification | `FOR UPDATE` on identity and user |
| Verify email | `FOR UPDATE` on challenge, identity, user; `FOR SHARE` on `student` role; `FOR UPDATE` on existing user roles |
| Create session | `FOR SHARE` on user, identity, credential (revalidated inside the transaction) |
| Update question draft | `FOR UPDATE` on version, `FOR SHARE` on question and on the author's grant rows |
| Submit, withdraw, review, publish, retire | `FOR UPDATE` on the newest version, `FOR SHARE` on question and on the actor's grant rows |
| Edit or publish a test template | `FOR UPDATE` on the newest template version, `FOR SHARE` on the actor's grant rows |
| Generate a test | `FOR SHARE` on the user and on each selected question version |
| Start an attempt | `FOR SHARE` on the test |
| Save an answer | `FOR UPDATE` on the attempt, then on the response row |
| Submit, or read the result of an expired attempt | `FOR UPDATE` on the attempt |

Timestamps written by the database use `clock_timestamp()` for expiry calculations.

## 3. Identity flows

### 3.1 Registration and verification

```mermaid
sequenceDiagram
  participant S as Caller (future endpoint)
  participant R as Registration
  participant DB as PostgreSQL
  participant E as EmailVerification
  S->>R: createPending({email}, lifetime)
  R->>DB: INSERT app_user (pending), user_identity (password, email)
  R->>DB: INSERT email_verification_challenge (sha256(token), expiry)
  R-->>S: {userId, token, email}  (token only for a trusted delivery adapter)
  S->>E: verify(token, {displayName, password})
  E->>DB: lock challenge+identity+user; mark consumed; identity verified; user active
  E->>DB: upsert password_credential (scrypt); grant global student role
```

Rules:

- `createPending` rejects any input containing `password` or `displayName`; only the holder of the verification token chooses credentials, which defeats account pre-hijacking.
- Tokens are 32 random bytes (base64url); only SHA-256 hashes are stored. Lifetime 1–86,400 s.
- `reissue` creates an additional challenge for a still-pending identity; earlier challenges stay valid until expiry or activation (policy to be approved).
- Activation replaces any legacy credential and assigns exactly the `student` role; it fails if the role row does not exist (no roles are seeded yet).
- Email normalisation and display-name bounds: `src/features/identity/identity-input.ts`.

### 3.2 Password authentication and sessions

- Hash format: `scrypt$32768$8$1$<salt>$<key>` (16-byte salt, 64-byte key, 64 MiB `maxmem`). Passwords are 1–1,024 UTF-8 bytes.
- `verifyPasswordWithDummy` always performs one scrypt derivation, using a fixed dummy hash when the account or hash is missing or malformed, so unknown users take similar time.
- `PasswordAuthentication.authenticate` returns a user ID only; it is not atomic with later work and must not authorise anything by itself.
- `createSession(email, password, lifetime)` verifies credentials, then in one transaction re-selects the same user/identity/credential with `FOR SHARE` (rejecting if anything changed), generates a 32-byte refresh token, stores its SHA-256 hex hash with a new `family_id`, and returns the raw token once. Lifetime 1–2,592,000 s.
- Not implemented: access tokens, refresh rotation, replay detection, revocation, device binding, rate limits.

## 4. Question drafts

- `validateSingleChoiceQuestion` (`src/features/question-bank/single-choice.ts`) checks a nonempty stem, at least two options with unique IDs and nonempty text, and a separate answer key whose `correctOptionId` references an existing option.
- `QuestionDraftRepository.create(actorId, input)`: in one transaction, checks the actor's exam-scoped `question.author` grant, inserts `question`, `question_version` (version 1, revision 1, `draft`, `single-choice`) and `question_answer_key`.
- `update(actorId, versionId, expectedRevision, content)`: locks the version, re-checks the grant for the question's exam, updates only if `revision = expectedRevision`, increments the revision and replaces the answer key; a stale revision raises `QuestionDraftConflictError` (optimistic concurrency).
- Grants: the actor must be an `active` user holding a role with `question.author` where `scope_type='exam'` and `scope_id` equals the exam. Global grants do not count.

## 5. Web preview (`apps/web`)

- App Router pages: `/` (dashboard with in-session `WorkspaceMetrics`), `/practice` (`PracticeDemo.tsx`), `/preview` (feature availability).
- Pure logic is separated and unit-tested: `practice-model.ts` (question bank, scoring, breakdowns, retry sets, dashboard aggregation), `practice-timer.ts`, `preview-notes.ts`, `preview-summary.ts`.
- Preview scoring: single-choice and assertion-reason by option equality; multi-correct requires an exact set match; numerical uses exact numeric equality with no tolerance. Accuracy excludes skipped questions. Timer: one minute per question, auto-submit at zero.
- State is React state and module memory; a refresh clears everything. No network calls.

## 6. Mobile preview (`apps/mobile`)

- `storage/bootstrap.ts` decides how to open the database: generate and store a 32-byte key on first run; refuse to open if database files exist without a key (or the reverse) to avoid silently recreating or exposing data. `storage/standalone.ts` binds this to `expo-secure-store` (`WHEN_UNLOCKED_THIS_DEVICE_ONLY`), `expo-sqlite` with SQLCipher, and `expo-file-system`; Android and iOS only.
- `storage/syntheticQuestions.ts` seeds two synthetic questions marked pending review.
- `practice/eligibility.ts` excludes unreviewed questions unless the user opts in; `practice/scoring.ts` and `practice/localPractice.ts` score and persist attempts and summaries.
- `importing/commit.ts` commits reviewed imports atomically as pending review only after rights and review confirmation, with attribution when required, and handles failure to delete the original file.

## 7. Configuration

| Variable | Used by | Notes |
|---|---|---|
| `PORT` | API | Validated integer, default 3000 |
| `DATABASE_URL` | API readiness, migrations, DB tests | DB tests refuse databases not named `aspiriq_test_*` |
| `NODE_ENV`, `AUTH_ENABLED` | API | Production with auth enabled fails at startup |
| `REDIS_URL` | API (Compose) | Passed but unused |
| `POSTGRES_*`, `REDIS_*`, `API_PORT` | Compose | `.env.example`, local only |

## 8. Build, test and delivery

| Part | Commands |
|---|---|
| API | `npm ci`, `format:check`, `lint`, `build`, `test` (80% line gate on `dist`), `db:migrate`, `test:db` |
| Web | `npm ci`, `lint`, `typecheck`, `test`, `build` |
| Mobile | `npm ci`, `format:check`, `lint`, `typecheck`, `test`, `npx expo install --check`, `npx expo export --platform android` |
| Pipeline tools | `python -m unittest discover -s pipeline -p 'test_*.py'`; routing and gate tests in `scripts/` |

CI (`.github/workflows/ci.yml`) routes each job class to GitHub-hosted or self-hosted runners via `route.yml`, optionally waits on the run-order `gate.yml`, can bundle Linux tasks into one job, and reports a single `CI result`. See [`docs/pipeline/workflows.md`](docs/pipeline/workflows.md).
