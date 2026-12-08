# AspirIQ System Architecture and Data Design

This document covers deliverables 7–14. It is an implementation baseline, not evidence that the services or security controls have already been built or independently certified.

## 7. Complete system architecture

### 7.1 Architectural style

Use a **modular monolith** for the NestJS API and background workers. Modules own their application logic and persistence access. They communicate through explicit application interfaces or versioned domain events; they do not import another module's repositories. Keep deployment simple at launch, but isolate bounded contexts, queues, and provider adapters so measured scaling pressure can justify extraction later.

### 7.2 Bounded contexts

| Module | Owns | Publishes / consumes |
|---|---|---|
| Identity & Access | Users, verified identities, sessions, roles, permissions, consent | `UserRegistered`, `SessionRevoked`, authorization changes |
| Exam Catalog | Exams, exam versions, curriculum tree, scoring/capability configuration | `ExamPublished`, `CurriculumPublished` |
| Question Bank | Question drafts/versions, assets, answer keys, moderation, provenance | `QuestionPublished`, `QuestionRetired` |
| Test Management | Templates, template versions, generation policies, test snapshots | `TestGenerated`, consumes catalog/question events |
| Attempt & Scoring | Attempts, response operations, scoring, results and review | `AttemptSubmitted`, `AttemptScored` |
| Learning Analytics | Derived aggregates, mastery, trends, readiness and predictions | Consumes scored-attempt events; outputs versioned insight snapshots |
| Tutor | Prompt/context assembly, provider routing, safety and feedback | Consumes authorized question/result context; emits tutor audit metadata |
| Offline & Sync | Pack manifests/entitlements, device sync cursors and operation receipts | Consumes catalog/test publication and attempt sync operations |
| Search | OpenSearch index projection and reindex jobs | Consumes publication events; never authorizes or scores |
| Notifications | Preferences, templates, delivery jobs, provider callbacks | Consumes opted-in domain events |
| Admin & Audit | Import jobs, review workflows, administrative audit, platform configuration | Consumes privileged action records |
| Gamification | XP, badges, streaks and leaderboard snapshots | Consumes eligible, deduplicated learning events |

### 7.3 Exam plugin/capability model

An exam is a versioned data bundle: identity, curriculum tree, locale, test policies, scoring rules, supported question-type IDs, difficulty labels, and optional capability settings. Runtime components resolve these values through validated registries.

- New exams that use registered question renderers, validators, scoring functions, and selection strategies are added by authorized data/content workflows without changing code.
- A new renderer, scoring semantic, or executable selection strategy is a software capability. It requires a reviewed implementation, compatibility tests on web/mobile, migration if needed, and a capability registry entry before content can reference it.
- Published exam configurations are immutable versions. A new version is activated explicitly; attempts retain their selected version.
- Configuration is validated against registered capabilities and limits (e.g., duration, question count, supported locales); administrators cannot upload executable scripts.

### 7.4 Runtime and trust boundaries

1. In server-managed mode, browser/mobile clients call the API over TLS and are untrusted; the server determines authoritative marks, deadlines, permissions, and answer-key access. Standalone mobile practice is a separate trust domain: the device stores keys and scores locally, which are extractable and modifiable and cannot establish authoritative results.
2. API application role authenticates/authorizes and accesses PostgreSQL under row-level policies. Background worker roles have only module-specific grants.
3. PostgreSQL is the source of truth; Redis entries and OpenSearch documents are disposable projections.
4. Object storage is private. API authorization precedes short-lived media URL issuance; uploads use constrained pre-signed URLs and content validation.
5. AI, OAuth, SMS/email, and push systems are external trust boundaries. Minimize payloads, apply timeouts, redact provider logs, and provide adapter-level failure handling.

### 7.5 Threat cases and controls

| Asset / entry point | Threat actor and abuse | Boundary/control | Required evidence |
|---|---|---|---|
| Student attempt/result via ID-based API routes | Another student guesses or substitutes an attempt ID/filter to read or alter results | Owning flow checks authenticated owner and scope; PostgreSQL RLS applies as a non-owner runtime role; inaccessible resources may be masked as 404 | Cross-user guessed-ID API and RLS integration tests in `docs/testing/test-map.md` |
| Correct-answer key in server-managed question/test delivery | Student inspects payload, cache, search index, event, or offline pack before review is allowed | Separate answer-key storage/grants; DTO allow-list; search/cache/offline projections omit keys; review endpoint checks attempt state and policy | Serialization/contract tests and index/cache/offline inspection |
| Standalone practice content and result | Device owner extracts keys or alters a result | Label local scores unofficial; prohibit their use as authoritative rankings; protect local data and backup confidentiality without claiming tamper resistance | Device extraction/tamper threat review and tests that local results do not enter authoritative leaderboards |
| Admin question import/upload | Malicious or malformed file attempts parser abuse, oversized resource use, or executable content | Bounded size/type/row count; parse in constrained non-executing path; private object storage; no arbitrary URL fetch; exam-scoped authorization | Malformed/oversized file tests; authorization and upload-content checks |
| OTP and OAuth entry points | Automated actor enumerates accounts, replays a challenge, or abuses provider redirects | Enumeration-resistant responses; per-address/IP/device quotas; single-use expiring challenges; PKCE/state/nonce and redirect allow-list | Rate-limit, replay, state/nonce mismatch, and provider-failure tests |
| Tutor request/provider response | Student content or prompt injection causes disclosure, unsafe advice, or fabricated answer changes | Provider remains unselected until ADR defines allowed fields/retention; prompts are version-controlled; no model authorization/tools; output is untrusted, validated and labeled | Adversarial evaluation set, provider timeout/malformed-output tests, data-flow review, and prompt/model release evidence |
| Privileged role or content publication | Compromised/scoped admin escalates access or publishes unreviewed content | Least privilege, exam scope, separation of duties, MFA/step-up for high-risk actions, append-only audit | Wrong-scope/self-approval negative tests and audit assertions |

### 7.6 AI provider boundary

The adapter contract may support OpenAI, Azure OpenAI, Anthropic, DeepSeek, or local models, but none is selected or approved. Before any provider call, an ADR must name the provider/model, allowed fields, retention/training terms, owner, timeout/retry/concurrency/cost budgets, prompt version, output validation, and rollback. Prompts and tool definitions live in version control. The model cannot access database tools or alter scores/content; its output is labeled, contextually encoded, and evaluated against representative relevance, safety, and prompt-injection cases.

## 8. High-level design

```mermaid
flowchart LR
  StudentWeb[Next.js Student Web]
  AdminWeb[Next.js Admin Portal]
  Mobile[Expo React Native]
  Edge[CDN / WAF / TLS Ingress]
  API[NestJS REST API]
  Worker[Background Workers]
  DB[(PostgreSQL)]
  Redis[(Redis)]
  S3[(Private S3-compatible Storage)]
  Search[(OpenSearch)]
  Queue[Job Queue / Outbox Relay]
  Providers[OAuth / OTP / Push / AI Providers]
  Obs[Metrics / Logs / Traces]

  StudentWeb --> Edge
  AdminWeb --> Edge
  Mobile --> Edge
  Edge --> API
  API --> DB
  API --> Redis
  API --> S3
  API --> Providers
  DB --> Queue
  Queue --> Worker
  Worker --> DB
  Worker --> Search
  Worker --> S3
  Worker --> Providers
  API --> Obs
  Worker --> Obs
```

### 8.1 Data and event flow

- A module transaction writes its durable state and an outbox event in the same PostgreSQL transaction.
- A relay publishes outbox entries to the configured queue and records delivery; consumers are idempotent using event ID and aggregate version.
- Event contracts live in `docs/api/events.md` and include event ID/name, schema version, UTC timestamp, producer, correlation ID, and a minimized business payload. Consumers validate versions, deduplicate effects, guard against out-of-order events, and send invalid/unknown messages to an observable dead-letter path; they never acknowledge-and-drop them.
- Analytics, search, notifications, and gamification are asynchronous projections. The API returns projection timestamps and can fall back to an explicit pending state.
- Attempt scoring is part of the critical result path. Scoring uses a versioned, deterministic function and writes the result transactionally; any slow secondary work is emitted after commit.
- Search indexing and Redis caching must be rebuildable. Never use cache/index state to make a final authorization or score decision.

Redis policy: PostgreSQL remains the source of truth. Cache only immutable, published exam/catalog versions under versioned keys with a proposed five-minute TTL; on a miss, read PostgreSQL and populate the cache; a new publication activates a new versioned key and emits invalidation for old keys. Do not cache authorization decisions, user-specific analytics, or answer keys. Rate-limit counters use bounded TTLs; authentication and privileged operations fail closed if the limiter is unavailable. Revisit TTL and cache use after query/load measurements.

### 8.2 Deployment topology

Containerize web/API/worker processes. Deploy behind a managed TLS ingress/WAF; run API stateless replicas, separately scaled workers, managed PostgreSQL with PITR, managed Redis, private object storage, and managed or operated OpenSearch. Kubernetes is a supported production target, but managed databases and storage are preferred over self-hosting their stateful workloads without an operations need. Separate development, staging, and production accounts/networks; use private subnets for data services and secret-manager-based configuration.

## 9. Low-level design

### 9.1 Module rules

- Each NestJS module exposes application services, DTOs, and event contracts; its repository implementation remains private.
- Controllers validate input and map application outcomes to HTTP. Domain code must not depend on NestJS request objects.
- Transactions are owned by the application use case that changes multiple records in one bounded context.
- Cross-context data is referenced by stable IDs and immutable version IDs. Consumers receive events or call a public application interface; no direct repository access.
- Validation schemas are versioned. Unknown question-type or scoring capability IDs are rejected at publish/generation time.

### 9.2 Test generation and scoring contracts

`GenerateTestRequest` identifies exam/version, template/version, mode, optional curriculum filters, difficulty preference, and idempotency key. The generator:

1. Authorizes exam and entitlement.
2. Resolves an immutable template and active exam configuration.
3. Builds eligible-question predicates from taxonomy, publication state, year, prior exposure, mastery, and question-type capabilities.
4. Selects according to a versioned strategy; stores question-version IDs, order/section, marks, negative marks, and policy version in a test snapshot.
5. Fails explicitly if constraints cannot be satisfied; any relaxation must be configured and returned to the user.

`ScoreAttempt` consumes the snapshot and final responses, applies the stored scoring-rule version, and persists score components and a result checksum. Replaying a submission returns the persisted result. A scoring algorithm change affects new snapshots only unless an explicit audited recalculation is commissioned.

### 9.3 Question content contract

Question versions have common fields (type, stem, locale, taxonomy, tags, difficulty, provenance, media references) plus a versioned type-specific payload. The payload is validated against the registered type schema. Correct answers and scoring metadata are stored separately from student-readable content and returned only to an authorized review response after policy permits. Media URLs are signed on demand.

### 9.4 Error handling and idempotency

Use the shared HTTP error envelope defined in [`docs/api/v1.md`](api/v1.md), with stable codes, safe messages, optional field details, and a correlation ID. Mutating APIs that clients may retry accept an `Idempotency-Key`; the server binds it to principal, route, and request digest with a bounded retention period. A repeated key with a different body is a conflict. Background consumers use event/operation IDs for deduplication.

## 10. Database ER diagram

The diagram omits lookup tables and non-owning analytics projections for legibility. `exam_node` represents subject/topic/chapter or another configured curriculum level; its `node_type` and parent relationship avoid hardcoding an exam's depth.

```mermaid
erDiagram
  USER ||--o{ USER_IDENTITY : has
  USER ||--o{ AUTH_SESSION : opens
  USER ||--o{ USER_ROLE : assigned
  ROLE ||--o{ USER_ROLE : grants
  ROLE ||--o{ ROLE_PERMISSION : contains
  PERMISSION ||--o{ ROLE_PERMISSION : included
  EXAM ||--o{ EXAM_VERSION : versions
  EXAM_VERSION ||--o{ EXAM_NODE : defines
  EXAM_NODE ||--o{ EXAM_NODE : parent_of
  EXAM_VERSION ||--o{ EXAM_PAPER : includes
  EXAM_PAPER ||--o{ QUESTION_PAPER : sources
  EXAM ||--o{ QUESTION : contains
  QUESTION ||--o{ QUESTION_VERSION : versions
  QUESTION_VERSION ||--o{ QUESTION_NODE : mapped
  EXAM_NODE ||--o{ QUESTION_NODE : classifies
  QUESTION_VERSION ||--|| QUESTION_ANSWER_KEY : scored_by
  QUESTION_VERSION ||--o{ QUESTION_OPTION : offers
  QUESTION_VERSION ||--o{ QUESTION_EXPLANATION : explains
  QUESTION_VERSION ||--o{ QUESTION_ASSET : illustrates
  TEST_TEMPLATE ||--o{ TEST_TEMPLATE_VERSION : versions
  TEST_TEMPLATE_VERSION ||--o{ TEST_TEMPLATE_RULE : configures
  TEST ||--o{ TEST_ITEM : contains
  QUESTION_VERSION ||--o{ TEST_ITEM : selected_as
  USER ||--o{ ATTEMPT : takes
  TEST ||--o{ ATTEMPT : attempted
  ATTEMPT ||--o{ ATTEMPT_RESPONSE : records
  QUESTION_VERSION ||--o{ ATTEMPT_RESPONSE : answered
  ATTEMPT ||--o| ATTEMPT_RESULT : scores
  USER ||--o{ BOOKMARK : saves
  USER ||--o{ USER_ANALYTIC_SNAPSHOT : aggregates
  READINESS_SNAPSHOT ||--o{ READINESS_PREDICTION : predicts
  QUESTION_VERSION ||--o| QUESTION_QUALITY_SNAPSHOT : measures
  USER ||--o{ AUDIT_EVENT : acts
  USER ||--o{ OFFLINE_PACK_GRANT : downloads
  ATTEMPT ||--o{ SYNC_OPERATION_RECEIPT : reconciles
  USER ||--o{ NOTIFICATION_PREFERENCE : configures
  USER ||--o{ NOTIFICATION_DELIVERY : receives
  USER ||--o{ USER_SUBSCRIPTION : enrolls
  SUBSCRIPTION_PLAN ||--o{ USER_SUBSCRIPTION : grants
  USER ||--o{ GAMIFICATION_EVENT : earns
  ACHIEVEMENT ||--o{ USER_ACHIEVEMENT : awards
  USER ||--o{ USER_ACHIEVEMENT : receives
  LEADERBOARD ||--o{ LEADERBOARD_ENTRY : ranks
  USER ||--o{ LEADERBOARD_ENTRY : appears
```

## 11. Normalized database schema

### 11.1 Conventions

- PostgreSQL; UUID primary keys; `timestamptz` in UTC; `created_at`/`updated_at`; foreign keys and check constraints for invariants.
- Use explicit join tables for many-to-many relationships. JSONB is reserved for versioned capability payloads/configuration, not unbounded relational lists.
- Published content is append-only/versioned. Avoid destructive cascading deletes on attempts, question versions, audit, or provenance.
- Index foreign keys and common filters. Add partial indexes for active sessions, published versions, and unfinished attempts based on measured query plans.
- Tables containing user-owned data include `user_id` or an equivalent ownership path for row-level access policies.
- Keep answer keys in a separately granted table/schema. API read roles for test delivery cannot select answer keys; scoring/review services use controlled access.

### 11.2 Core entities and fields

Migration `0001` creates `exam`, `exam_version`, and `exam_node`, enforcing unique codes/versions, parent-in-version references and published-version/node immutability, including locking against concurrent publication. Migration `0002` adds the identity, password credential, session, and RBAC schema foundation. Migration `0003` adds draft-only single-choice question/version storage and a separate answer-key table; its internal repository validates and writes content and keys transactionally with revision-checked edits and active exam-scoped `question.author` checks. Migration `0004` adds hashed email-verification challenges for pending password identities. Internal registration creates email-only pending accounts; the verifier consumes a valid challenge and atomically stores a token-holder-selected name and password and the provisioned student role. Email delivery and endpoints are not implemented. Authentication, permission provisioning, database-role separation, provenance, review and publication are not implemented. Public registration/login/recovery flows, audit, RLS and the remaining tables below are not implemented; database status changes alone are not an approved publication workflow.

| Area | Tables and principal fields |
|---|---|
| Identity | `app_user(id, status, display_name, locale, timezone, email_verified_at, created_at)`; `user_identity(id, user_id, provider, provider_subject, email, verified_at)` with unique `(provider, provider_subject)` and case-insensitive email uniqueness; `password_credential(user_id, password_hash)`; `auth_session(id, user_id, refresh_hash, family_id, device_id, expires_at, revoked_at, last_used_at)`; `role`, `permission`, `role_permission`, `user_role(user_id, role_id, scope_type, scope_id)` |
| Exam catalog | `exam(id, code, status)`; `exam_version(id, exam_id, version, title, locale, config_json, status, published_at)`; `exam_node(id, exam_version_id, parent_id, node_type, code, name, sort_order, metadata_json)`; `scoring_policy_version(id, exam_version_id, rules_json, version)`; `exam_paper(id, exam_version_id, year, paper_code, title, provenance, licence_status)` |
| Question bank | `question(id, exam_id, stable_code, lifecycle_status)`; `question_version(id, question_id, version, type_id, locale, stem_json, payload_json, difficulty, provenance_json, status, created_by, published_at)`; `question_node(question_version_id, exam_node_id)`; `question_paper(question_version_id, paper_id, sequence_number)`; `question_option(id, question_version_id, code, content_json, sort_order)`; `question_answer_key(question_version_id, answer_json, scoring_json)`; `question_explanation(id, question_version_id, locale, explanation_type, content_json, status)`; `question_asset(id, question_version_id, object_key, media_type, rights, alt_text)`; `question_review(id, question_version_id, reviewer_id, decision, reason, decided_at)` |
| Tests | `test_template(id, exam_id, code, lifecycle_status)`; `test_template_version(id, template_id, version, mode, duration_seconds, question_count, config_json, status)`; `test_template_rule(id, template_version_id, rule_type, rule_json, priority)`; `test(id, user_id, exam_version_id, template_version_id, generated_at, expires_at, snapshot_hash, selection_version, state)`; `test_item(test_id, position, question_version_id, section_node_id, marks, negative_marks, item_snapshot_json)` |
| Attempts | `attempt(id, user_id, test_id, state, started_at, submitted_at, device_id, client_attempt_id)`; `attempt_response(id, attempt_id, question_version_id, answer_json, marked_for_review, visited, revision, updated_at)`; `attempt_operation(id, attempt_id, operation_id, sequence, operation_json, accepted_at, result_code)`; `attempt_result(attempt_id, scoring_policy_version_id, score, positive_marks, negative_marks, correct_count, incorrect_count, skipped_count, accuracy, elapsed_seconds, result_json, checksum, scored_at)` |
| Learning | `bookmark(id, user_id, target_type, target_id, collection_id, created_at)`; `bookmark_collection(id, user_id, name)`; `user_analytic_snapshot(id, user_id, exam_id, range_start, range_end, metrics_json, model_version, computed_at)`; `mastery_snapshot(id, user_id, exam_node_id, mastery, evidence_count, model_version, computed_at)`; `readiness_snapshot(id, user_id, exam_id, score, category, risk_json, model_version, computed_at)`; `readiness_prediction(id, readiness_snapshot_id, predicted_score_low, predicted_score_high, predicted_percentile_low, predicted_percentile_high, model_version, computed_at)` |
| Quality/admin | `question_report(id, user_id, question_version_id, category, detail_redacted, status, created_at)`; `question_quality_snapshot(question_version_id, window_start, window_end, attempts, correct_rate, incorrect_rate, skip_rate, avg_seconds, report_count, health_score, computed_at)`; `import_job(id, actor_id, exam_id, format, status, source_object_key, report_object_key)`; `audit_event(id, actor_id, action, resource_type, resource_id, scope_id, request_id, before_hash, after_hash, occurred_at)` |
| Offline/integration | `offline_pack_grant(id, user_id, device_id, test_id, pack_version, expires_at, revoked_at)`; `sync_operation_receipt(id, user_id, device_id, operation_id, payload_hash, outcome, received_at)`; `outbox_event(id, aggregate_type, aggregate_id, aggregate_version, event_type, payload, occurred_at, published_at)`; `processed_event(consumer, event_id, processed_at)` |
| Engagement and plans | `notification_preference(user_id, channel, enabled, quiet_hours_json)`; `notification_delivery(id, user_id, event_id, channel, template_version, state, scheduled_at, delivered_at)`; `achievement(id, code, rule_version, status)`; `user_achievement(user_id, achievement_id, awarded_at, evidence_json)`; `gamification_event(id, user_id, source_event_id, xp_delta, occurred_at)`; `leaderboard(id, exam_id, scope_type, scope_id, window_start, window_end, eligibility_version, computed_at)`; `leaderboard_entry(leaderboard_id, user_id, rank, score, display_alias)`; `subscription_plan(id, code, version, terms_json, status)`; `user_subscription(id, user_id, subscription_plan_id, status, starts_at, ends_at, provider_reference)` |

### 11.3 Integrity and retention rules

1. Enforce unique stable question codes within an exam; unique `(question_id, version)`; unique `(exam_version_id, code)` for curriculum nodes; and unique `(test_id, position)` / `(attempt_id, question_version_id)` as applicable.
2. Validate every test item belongs to the test's exam version and references a published question version compatible with its capability set.
3. Use a single state-transition service for attempts (`created → in_progress → submitted → scored`; terminal/expired states are explicit). Database constraints guard impossible transitions where practical.
4. Store client operation IDs and payload hashes; repeated IDs with a changed hash are rejected, not treated as retries.
5. Define privacy retention and deletion/anonymization policies before launch. Audit records must not retain raw credentials, OTPs, access tokens, or full answer keys.
6. Use migrations for schema changes. Production migration role is separate from application roles; migrations are backward-compatible during rolling deploys.
7. PYQ paper/year/provenance is normalized through `exam_paper` and `question_paper`; a question may appear in multiple papers without duplicating its authored content.
8. Leaderboard snapshots contain only policy-approved display identifiers. Notification and gamification consumers deduplicate by source event; subscription provider references are opaque identifiers, never payment credentials.

### 11.4 PostgreSQL row-level security

Enable and `FORCE ROW LEVEL SECURITY` on user-owned tables. The API starts a transaction and sets verified principal context with transaction-local settings; policies constrain reads/writes to that principal and permitted administrative scope. The application database role must not own protected tables or have `BYPASSRLS`. Migrations use a separate owner role. Workers receive explicit narrowly scoped roles/policies. Test policies as ordinary runtime roles, including cross-user negative tests; do not rely on controller checks alone.

## 12. Backend folder structure

```text
apps/api/
  src/
    platform/           # startup, config, composition root, transport
    features/
      identity/
        contract.* flow.* rules.* data.* public.* feature.md
      exam-catalog/
        contract.* flow.* rules.* data.* public.* feature.md
      question-bank/
      test-delivery/
      attempts/
      analytics/
      tutor/
      offline-sync/
      search/
      notifications/
      admin-audit/
    shared/             # mechanism only, extracted after a second real use
    integrations/       # provider adapters composed by platform
    jobs/               # worker entry points call owning feature flows
  test/
    unit/
    integration/
    api/
  migrations/
```

Each feature exports a small public contract; features do not import another feature's internals or repositories. Rules remain framework-, database-, network-, clock-, and environment-independent. Controllers are thin adapters to feature flows. `shared/` is for reusable mechanisms, not business policies.

## 13. Web folder structure

```text
apps/web/
  src/
    platform/           # app entry, routing host, configuration
    app/
      (student)/
      admin/
      auth/
    features/
      dashboard/
        contract.* flow.* rules.* ui/ feature.md
      test-player/
      results/
      question-management/
      exam-configuration/
    shared/             # design primitives/mechanisms after second use
    data/               # API client implementations injected at composition root
    state/              # client-only UI state
    styles/
  tests/
    unit/
    integration/
    e2e/
```

Server state and API cache belong in TanStack Query; Zustand is for ephemeral client state such as player navigation/UI preferences, not a second source of server truth. Admin routes enforce UX permissions but the API remains authoritative.

## 14. Mobile folder structure

```text
apps/mobile/
  app/                 # Expo Router routes
  src/
    platform/          # startup, route host, composition root
    features/
      auth/
      dashboard/
      test-player/
      results/
      offline-packs/
      sync/
    shared/            # design primitives/mechanisms after second use
    data/              # SQLite/API adapters owned by the relevant feature
    state/             # transient screen state
  tests/
```

Use SQLite for offline records and a key protected by iOS Keychain/Android Keystore; use platform secure storage APIs through an audited library. Encrypt sensitive local database/content at rest, exclude secrets/content from backups where policy requires, and wipe revoked/expired packs according to policy. Offline sync and conflict rules are specified separately before release.

Offline conflict policy: an active offline attempt is leased to one device, which is the only writer for that attempt until it is submitted, expired, or explicitly transferred online. Each operation has a stable operation ID and per-attempt sequence. Replayed acknowledged operations are idempotent; a changed payload for the same ID is rejected; a gap or stale revision returns an explicit conflict and current server cursor. The app preserves unacknowledged local operations and gives the student a retry/review action; it must not silently overwrite the server or delete the local journal. Lease transfer and recovery after device loss require an online, audited action.

