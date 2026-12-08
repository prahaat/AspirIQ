# Critical Journey Test Map

Critical-journey entries below are planned unless a partial implementation is identified. Update this map alongside those tests and acceptance criteria.

The API foundation has focused liveness, safe error envelope, port-validation and generated-OpenAPI tests in `apps/api/test/api.test.mjs`. They do not satisfy any of the critical-journey acceptance criteria below.

| Requirement / AC | Planned evidence | Current status |
|---|---|---|
| REQ-001 AC-1 email verification and default student role | Unit challenge rules; API contract; registration/session persistence; E2E sign-in smoke | Partial internal foundation: `apps/api/test/registration.test.mjs` and `apps/api/test-db/email-verification.test.mjs` cover email-only pending creation, token-holder-selected credentials, legacy pending-account reclaim, duplicates and rollback; `apps/api/test/email-verification.test.mjs` covers challenge rules. Safe public registration, delivery, approved role policy, endpoints and sessions remain unimplemented. |
| REQ-001 AC-2 enumeration-resistant login/recovery and expiring reset tokens | Unit/API negative tests; provider-timeout integration test | Not implemented. Email-verification challenges have expiry and replay checks, but they are not password-reset tokens and there are no rate limits or HTTP flows. |
| REQ-001 AC-3 cross-user session access denied | API and RLS integration negative test | Not implemented |
| REQ-002 AC-1 new exam uses registered capabilities without an exam-specific release | Unit schema/registry tests; admin API contract | Partial: `apps/api/test-db/exam-catalog.test.mjs` verifies storage constraints only; registry, authorization and publishing are not implemented |
| REQ-002 AC-2 question payload, taxonomy, rights, type, and capability are validated | Unit schema/registry tests; admin API negative contract test | Partial building block: `apps/api/test/single-choice.test.mjs` verifies single-choice stem, options and separate answer-key validation; `apps/api/test/question-drafts.test.mjs` covers internal transactional persistence and revision conflicts. `apps/api/test-db/question-drafts.test.mjs` exercises PostgreSQL persistence, rollback and competing edits. The repository is not exposed as an authorized API; taxonomy, rights, provenance, capability registration and other types remain unimplemented. |
| REQ-002 AC-3 invalid import commits no partial rows | Unit validation; disposable-DB transaction integration | Not implemented |
| REQ-002 AC-4 publish preserves immutable versions and separation of duties | API/integration permission and stale-version tests; admin E2E | Not implemented |
| REQ-003 AC-1 deterministic test snapshot | Unit selection rules; integration snapshot test; API contract | Not implemented for server-managed tests. The synthetic web preview has a question palette, in-memory review markers, and a local countdown/auto-submit only; these do not satisfy the acceptance criterion or enforce a server deadline. |
| REQ-003 AC-2 generation reports shortage without policy relaxation | Unit selection rules; API negative contract test | Not implemented |
| REQ-003 AC-3 response retry is idempotent and stale revisions conflict | Unit rules; API/integration retry and duplicate tests | Not implemented |
| REQ-003 AC-4 submission scores once from stored versions | Scoring unit tests; DB integration; student E2E | Not implemented for server-managed tests. Web sample-scoring unit tests cover local synthetic single-choice, exact-match multi-correct, assertion-reason, and exact-numeric-match previews only; no stored versions or authoritative scoring are involved. |
| REQ-004 AC-1 PYQ filters preserve year/provenance | API contract and database integration tests | Not implemented |
| REQ-004 AC-2 adaptive selection uses recorded policy | Unit policy tests; test-generation integration | Not implemented |
| REQ-004 AC-3 non-repeat shortage is explicit | Unit selection tests; API negative contract test | Not implemented |
| Iteration 3 wrong-question/revision and answer review (acceptance criteria pending) | Define production criteria; result-review and account-backed retry/notes E2E tests | Preview only: synthetic results show answers and explanations and support tab-memory notes; unit tests verify separate incorrect/skipped retry sets, reject mismatched results, and exercise independent note edits/removal and bounds. Reviewed content, account-backed history and production criteria remain pending. |
| REQ-005 Iteration 2 subject/topic breakdown (acceptance criteria pending) | Define production criteria; unit aggregation, API ownership and result E2E tests | Preview only: web scoring tests cover subject/topic counts and answered-only accuracy for one synthetic sample, including empty groups and identical topic labels in different subjects. Approved taxonomy, persisted results and production criteria remain pending. |
| REQ-005 AC-1 overview/trends are scoped and report window/freshness | Unit aggregation tests; API ownership and response contract | Partial preview only: dashboard counts synthetic attempts in current in-memory app session; not account-scoped, persisted, or server-backed. |
| REQ-005 AC-2 stale/insufficient evidence is clearly disclosed | Unit aggregation tests; API contract | Not implemented |
| REQ-005 AC-3 readiness includes model version/time/uncertainty | Unit calculation tests; API contract and E2E chart accessibility checks | Not implemented |
| REQ-006 AC-1 AI failure cannot block scoring; output validated | Provider-adapter tests for timeout/malformed response; safety/evaluation set | Not implemented |
| REQ-006 AC-2 encrypted local journal survives termination and retains unacknowledged work | Encrypted SQLite tests; device lifecycle/network interruption E2E | Not implemented |
| REQ-006 AC-3 operation retry is idempotent; changed payload/device/revision conflicts are visible | Sync unit/DB idempotency tests; cross-device API negative test; mobile conflict UX test | Not implemented |
| REQ-006 AC-4 standalone offline attempt and unofficial result survive restart | Encrypted local storage, scoring and device offline/restart E2E; leaderboard isolation | Partial: preview saves completed synthetic attempts and summaries; unit tests use in-memory SQLite. Device restart, native encryption, recovery and result-isolation verification remain unimplemented |
| REQ-006 AC-5 optional encrypted drive backup preserves data on failure or conflict | Provider adapter, key recovery, interrupted backup and conflict-resolution device tests | Not implemented |
| REQ-006 AC-6 licensed source collection defaults to review; opt-in permits labeled unverified practice questions | Source rights/provenance, default review gate, opt-in and disable, labels/result isolation, scheduler/network failure and malicious-source tests | Eligibility/scoring unit tests and an in-memory SQLite test for synthetic records only; actual source collection, device persistence, settings, UI labels and result isolation remain unimplemented |
| REQ-007 AC-1 bookmark ownership is enforced | API/RLS negative tests and student E2E | Not implemented. Synthetic web bookmarks are client-memory preview state only; no account ownership or server authorization is implemented. |
| REQ-007 AC-2 quality metrics include denominators/window | Unit aggregation tests; admin API contract | Not implemented |
| REQ-007 AC-3 recommendation does not auto-change content | Unit policy tests; admin API negative test | Not implemented |
| REQ-007 AC-4 notification opt-out and privacy | Notification adapter integration; preference API and tap/opt-out E2E | Not implemented |
| REQ-008 AC-1 server-side permission/scope denial | API contract negative tests | Partial internal repository only: `apps/api/test-db/question-drafts.test.mjs` covers active exam-scoped author grants, wrong scope, disabled/missing users, no role, global-only grants, revocation and grant locking. Authentication, API-level denial, permission provisioning and broader resource checks remain unimplemented. |
| REQ-008 AC-2 cross-owner/scope isolation | Cross-user and cross-exam API/RLS tests using non-owner DB role | Not implemented |
| REQ-008 AC-3 privileged action is audited | Integration test asserts audit event and no sensitive values | Not implemented |
| REQ-008 AC-4 answer key withheld until allowed review | API contract and serialization/security tests | Not implemented |
| REQ-009 AC-1 SLO/load targets met on representative data | Automated performance workload with p95/p99, throughput and error budgets | Not implemented |
| REQ-009 AC-2 failure alerts and correlation path | Observability integration test; alert/runbook exercise | Partial — API liveness/readiness and generic error correlation IDs exist; owned alerting and runbook exercise remain unimplemented |
| REQ-009 AC-3 recovery target verified | Staging backup restore and runbook exercise | Not implemented |
| REQ-009 AC-4 accessibility journey verified | Keyboard/screen-reader checks and supported mobile device tests | Not implemented |

Each applicable API acceptance criterion requires a contract test against [`docs/api/v1.md`](../api/v1.md); standalone-only behavior also requires device tests without an API. Security tests include guessed IDs, cross-owner reads/writes, invalid scopes, duplicate/replayed operations, and provider failures where applicable.

