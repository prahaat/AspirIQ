# AspirIQ Database Design

**Status:** As-built schema from migrations `0001`–`0013` (0007 for CT-1, 0008 for AZ-1, 0009 for CT-2, 0010 for CT-3, 0011 for TS-1, 0012 for TS-2, 0013 for TS-3). The full target model (tests, attempts, results, learning, quality, offline, notifications, plans, gamification, audit) is in [`docs/02-system-architecture-and-data.md` §10–11](docs/02-system-architecture-and-data.md#10-database-er-diagram) and is **not yet built**.

## 1. Platform and conventions

- **Server:** PostgreSQL 17 (CI and Compose); the audit also verified all migrations and DB tests on PostgreSQL 16.
- **Migrations:** plain SQL in `apps/api/migrations`, applied in order by `node-pg-migrate` (`npm run db:migrate`) with its history table and advisory lock; each migration in its own transaction. Forward-only: never edit an applied migration, ship a new one.
- **Keys and time:** UUID primary keys via `gen_random_uuid()`; `timestamptz` columns; `created_at`/`updated_at` defaults `now()` (no `updated_at` triggers yet; application code sets it on update).
- **Integrity:** foreign keys without cascading deletes; CHECK constraints for enumerations and non-empty text; JSONB only for configuration and capability payloads.
- **Roles and RLS:** not yet implemented. Migrations and the application currently use the same database user.
- **Test isolation:** DB tests refuse any database not named `aspiriq_test_*`.

## 2. ER diagram (as built)

```mermaid
erDiagram
  APP_USER ||--o{ USER_IDENTITY : has
  APP_USER ||--o| PASSWORD_CREDENTIAL : has
  APP_USER ||--o{ AUTH_SESSION : opens
  APP_USER ||--o{ USER_ROLE : assigned
  ROLE ||--o{ USER_ROLE : grants
  ROLE ||--o{ ROLE_PERMISSION : contains
  PERMISSION ||--o{ ROLE_PERMISSION : included
  USER_IDENTITY ||--o{ EMAIL_VERIFICATION_CHALLENGE : proves
  EXAM ||--o{ EXAM_VERSION : versions
  EXAM_VERSION ||--o{ EXAM_NODE : defines
  EXAM_NODE ||--o{ EXAM_NODE : parent_of
  EXAM ||--o{ QUESTION : contains
  QUESTION ||--o{ QUESTION_VERSION : versions
  QUESTION_VERSION ||--o| QUESTION_ANSWER_KEY : scored_by
  APP_USER ||--o{ QUESTION_VERSION : authors
```

`user_role.scope_id` is a polymorphic reference (for example an `exam.id` when `scope_type='exam'`) and has no foreign key.

## 3. Tables

### 3.1 Exam catalog (`0001_exam_catalog.sql`)

| Table | Columns | Constraints and indexes |
|---|---|---|
| `exam` | `id`, `code`, `status` (`draft`/`active`/`retired`), timestamps | `code` unique, pattern `^[A-Z][A-Z0-9_-]{1,63}$` |
| `exam_version` | `id`, `exam_id`, `version`, `title`, `locale`, `config_json`, `status` (`draft`/`published`), `published_at`, timestamps | Unique `(exam_id, version)`; `published_at` set iff published; `config_json` must be an object |
| `exam_node` | `id`, `exam_version_id`, `parent_id`, `node_type`, `code`, `name`, `sort_order`, `metadata_json`, timestamps | Unique `(exam_version_id, code)`; parent must be in the same version (composite FK); not its own parent; index `(exam_version_id, parent_id)` |

Triggers:

- `exam_version_immutable`: `UPDATE` or `DELETE` of a published version raises `23514`.
- `exam_node_immutable`: insert, update or delete of a node whose version is published raises `23514`; nodes cannot move between versions. The trigger takes `FOR SHARE` on the version row to serialise with concurrent publication.

Not enforced yet: cycles deeper than self-reference in the node tree; `node_type` vocabulary (subject/chapter/topic) is free text.

### 3.2 Identity and RBAC (`0002_identity_password.sql`)

| Table | Columns | Constraints and indexes |
|---|---|---|
| `app_user` | `id`, `status` (`pending_verification`/`active`/`disabled`), `display_name`, `locale`, `timezone`, `email_verified_at`, timestamps | Non-empty display name |
| `user_identity` | `id`, `user_id`, `provider` (`password`/`google`/`apple`), `provider_subject`, `email`, `verified_at`, `created_at` | Unique `(provider, provider_subject)`; unique `lower(email)` where not null; index on `user_id` |
| `password_credential` | `user_id` (PK), `password_hash`, timestamps | One credential per user; scrypt hash string |
| `auth_session` | `id`, `user_id`, `refresh_hash`, `family_id`, `device_id`, `expires_at`, `revoked_at`, `last_used_at`, `created_at` | `refresh_hash` unique; partial index `(user_id, expires_at)` where not revoked |
| `role` | `id`, `code`, `description`, `created_at` | `code` unique |
| `permission` | `id`, `code`, `description`, `created_at` | `code` unique |
| `role_permission` | `role_id`, `permission_id` | PK both; reverse index |
| `user_role` | `id`, `user_id`, `role_id`, `scope_type` (default `global`), `scope_id` | Global ⇔ null scope; partial unique indexes for global and scoped grants; index `(role_id, user_id)` |

No roles or permissions are seeded. Activation expects a `student` role and the authoring check expects a `question.author` permission; both must be provisioned by a future migration or admin flow.

### 3.3 Question drafts (`0003_question_drafts.sql`)

| Table | Columns | Constraints and indexes |
|---|---|---|
| `question` | `id`, `exam_id`, `stable_code`, `created_at` | Unique `(exam_id, stable_code)` |
| `question_version` | `id`, `question_id`, `version`, `revision`, `type_id`, `status`, `stem`, `options_json`, `created_by`, timestamps | `type_id = 'single-choice'` and `status = 'draft'` only; unique `(question_id, version)`; `options_json` must be an array; index on `created_by` |
| `question_answer_key` | `question_version_id` (PK), `answer_json` | Separate table so it can later be granted only to scoring/review roles |

`revision` supports optimistic concurrency for draft edits. Migration 0010 widened `status` and added publication immutability (§3.10); later migrations must widen `type_id` and add taxonomy mapping (`question_node`), explanations, assets and provenance as in the target design.

### 3.4 Email verification (`0004_email_verification.sql`)

| Table | Columns | Constraints and indexes |
|---|---|---|
| `email_verification_challenge` | `id`, `identity_id`, `email_snapshot`, `token_hash` (32-byte SHA-256), `expires_at`, `consumed_at`, `created_at` | `token_hash` unique; expiry after creation; index on `identity_id` |

### 3.5 Seed data (`0005_seed_student_role.sql`)

Inserts the `student` role (idempotent `ON CONFLICT (code) DO NOTHING`). Email verification grants it on activation. No permissions are attached yet (AZ-2).

### 3.6 Session access tokens (`0006_session_access_tokens.sql`)

Adds `auth_session.access_hash` (SHA-256 hex, unique) and `access_expires_at`. Checks: both set or both null, and the access token never outlives the session. See [ADR 0006](docs/decisions/0006-opaque-access-tokens.md).

### 3.7 Exam configuration (`0007_exam_configuration.sql`)

Seeds permissions `exam.configure` and `exam.publish` and roles `exam_administrator` and `exam_publisher` with those permissions (idempotent). No user is granted them. Adds the partial unique index `exam_version_one_draft` on `exam_version (exam_id) WHERE status = 'draft'`, so each exam has at most one draft. Used by the exam catalog feature (CT-1).

### 3.8 Audit events (`0008_audit_event.sql`)

`audit_event`: `occurred_at` (`clock_timestamp()`), `actor_user_id` (no foreign key, so events outlive account erasure), `action` (dotted lower-case, e.g. `exam.version.published`), `resource_type`, `resource_id`, `scope_type` (`global` or `exam`) with `scope_id`, `request_id` (the correlation ID), `details_json` (object, at most 4 KB). Indexed by resource, actor and scope. Triggers reject `UPDATE`, `DELETE` and `TRUNCATE` (append-only). Written only through `recordAudit` (`src/platform/audit.ts`) inside the transaction of the change.

### 3.9 Question topic mapping (`0009_question_topic_mapping.sql`)

Seeds the `question.author` permission and the `question_author` role (idempotent, not granted). Adds nullable `question_version.topic_node_id` → `exam_node(id)` with a partial index, and the trigger `question_version_topic_exam` that refuses a node whose exam differs from the question's exam (`23514`). The API further requires a `topic` node of the newest published curriculum.

### 3.10 Question review and publication (`0010_question_review_publish.sql`)

Seeds the permissions `question.review`, `question.publish`, `question.retire` and the roles `question_reviewer` (review) and `question_publisher` (publish, retire), idempotent and not granted. `question_version.status` widens to `draft`, `in_review`, `approved`, `published`, `retired`, with new columns `updated_by`, `submitted_by`/`submitted_at`, `published_by`/`published_at` and `retired_at`, plus checks that those fields match the status. A partial unique index allows one `published` version per question.

`question_review`: `question_version_id`, `revision` (the revision reviewed), `reviewer_id`, `decision` (`approved` or `rejected`), `reason` (1–2,000 characters), `created_at`. Append-only by trigger.

Trigger `question_version_lifecycle`: new versions start as `draft`; only drafts can be deleted; outside `draft`, content, answer key reference, type, revision and identity cannot change; the only transitions are `draft → in_review`, `in_review → draft | approved`, `approved → draft | published`, `published → retired`; publication fields never change once set, and retired rows are fully immutable. Trigger `question_answer_key_draft_only` lets an answer key change only while its version is a draft.
### 3.11 Test templates and generated tests (`0011_test_generation.sql`)

| Table | Key columns | Notes |
|---|---|---|
| `test_template` | `id`, `exam_id`, `code`, `created_by` | Unique `(exam_id, code)` |
| `test_template_version` | `template_id`, `version`, `title`, `mode` (`full`/`subject`), `duration_seconds`, `marks_correct`, `marks_incorrect`, `sections_json` (1–10 `{subjectCode, questionCount}`), `question_count`, `status` (`draft`/`published`), `updated_by`, `published_by`/`published_at` | One draft per template; `subject` mode has one section; trigger makes published versions immutable and undeletable |
| `test` | `user_id`, `exam_id`, `exam_version_id`, `template_version_id`, `idempotency_key`, `selection_version`, `seed`, `question_count`, `duration_seconds`, `snapshot_hash`, `generated_at` | Unique `(user_id, idempotency_key)`; append-only (update, delete, truncate blocked) |
| `test_item` | PK `(test_id, position)`, `question_version_id`, `section_code`, `marks`, `negative_marks` | A question version appears once per test; insert trigger accepts only `published` question versions; append-only |

The seed and `selection_version` (`seeded-md5-v1`) reproduce the selection: questions ordered by `md5(seed || question_version_id)`. `snapshot_hash` is a SHA-256 over the selection inputs and items.
### 3.12 Attempts and saved responses (`0012_test_attempts.sql`)

| Table | Key columns | Notes |
|---|---|---|
| `attempt` | `id`, `test_id` (unique: one attempt per test, placeholder), `user_id`, `status` (`in_progress` only until TS-3), `started_at`, `deadline_at` | Foreign key `(test_id, user_id)` → `test(id, user_id)` so only the test's owner has an attempt; trigger blocks deletes and changes to identity or timing |
| `attempt_response` | PK `(attempt_id, question_version_id)`, `test_id`, `selected_option_id`, `marked_for_review`, `revision`, `idempotency_key`, `request_hash`, `saved_at` | Foreign key `(test_id, question_version_id)` → `test_item` keeps answers inside the test; trigger refuses saves after `deadline_at` + 15 s (placeholder grace), revisions that do not go up by one, and deletes |

`attempt_response` holds only the current answer; history and offline operation logs (`attempt_operation`) are not built yet.
### 3.13 Submission and scoring (`0013_attempt_scoring.sql`)

`attempt.status` widens to `in_progress`/`submitted` with `submitted_at` and `submit_reason` (`student` or `expired`); the guard trigger now also makes submitted attempts final, and the response trigger already refuses saves once the status is not `in_progress`.

| Table | Key columns | Notes |
|---|---|---|
| `attempt_result` | `attempt_id` (PK), `scoring_version`, `score`, `max_score`, `correct_count`, `incorrect_count`, `skipped_count`, `accuracy_percent` (whole percent or null), `time_taken_seconds`, `sections_json`, `scored_at` | One per attempt; append-only (update, delete, truncate blocked) |
| `attempt_item_score` | PK `(attempt_id, position)`, `question_version_id`, `selected_option_id`, `outcome` (`correct`/`incorrect`/`skipped`), `awarded` | Per-question outcome used by review; append-only |

## 4. Sensitive data in the schema

| Column | Classification | Handling |
|---|---|---|
| `user_identity.email`, `email_verification_challenge.email_snapshot` | Personal | Retention policy pending |
| `password_credential.password_hash` | Highly restricted | scrypt; never logged |
| `auth_session.refresh_hash`, `auth_session.access_hash`, `email_verification_challenge.token_hash` | Highly restricted | Hashes only; raw tokens never stored |
| `question_answer_key.answer_json` | Highly restricted | Separate table; role separation pending |
| `audit_event` (actor, resource, details) | Restricted (security record) | Redacted details, no credentials or answer keys; retention period pending (E0 privacy); runtime role should get `INSERT` only (AZ-3) |

Full inventory: [`docs/privacy.md`](docs/privacy.md).

## 5. Gap to target model

| Target area (docs/02 §11.2) | Built |
|---|---|
| Identity, RBAC | Yes (seeded `student`, `exam_administrator`, `exam_publisher`; no audit) |
| Exam catalog | Yes, with admin and public API (CT-1); no papers/PYQ tables |
| Question bank | Drafts with one topic mapping and an admin API (CT-2); options in JSONB; no explanations/assets, no publication |
| Tests, attempts, results | Templates and test snapshots (TS-1, 0011), attempts and saved answers (TS-2, 0012), results (TS-3, 0013); recalculation records not yet |
| Learning (bookmarks, analytics, readiness) | No |
| Quality, reports, audit | Audit only (`audit_event`, AZ-1); no quality or reports |
| Offline packs, sync receipts, outbox | No |
| Notifications, subscriptions, gamification | No |
| RLS and role separation | No |

## 6. Mobile local database

`standalone-practice.db` on the device: SQLite encrypted with SQLCipher, key in platform secure storage. Holds synthetic or imported questions with review status, attempts and summaries for standalone practice. Its schema is created in `apps/mobile/src/storage/bootstrap.ts`, `apps/mobile/src/storage/syntheticQuestions.ts` and `apps/mobile/src/practice/localPractice.ts`; it is never synchronised with the server.
