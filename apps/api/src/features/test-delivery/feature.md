# Feature: Test delivery

**Requirements:** [REQ-003 Test delivery and scoring](../../../../../docs/requirements/REQ-003-test-delivery-and-scoring.md) AC-1 to AC-4, part of [REQ-008](../../../../../docs/requirements/REQ-008-security-authorization-and-audit.md) AC-4; [ADR 0003](../../../../../docs/decisions/0003-immutable-content-and-attempt-snapshots.md)
**Status:** Test templates and test generation (TS-1) and attempts with saved answers (TS-2), development only behind `AUTH_ENABLED`. Submission, scoring and review (TS-3) too. **Placeholder rules** until the Product Owner decides: one attempt per test, no pause, 15-second save grace (`SAVE_GRACE_SECONDS` and migration 0012's trigger); whole-percent accuracy rounded half up (`scoring.ts`); expired attempts are submitted when the result is opened; review opens on submission.
**Contract:** `/admin/test-templates`, `/test-templates`, `/tests`, `/attempts` in [`API_DOCUMENTATION.md`](../../../../../API_DOCUMENTATION.md)

**Wiring:** `TestDeliveryModule` imports `IdentityModule` for the bearer guard and builds `TestTemplates`, `TestGenerator`, `Attempts` and `Results` from the shared `Database.pool`.

## Public surface (today)

| Export                                                                  | File                     | Purpose                                                                              |
| ----------------------------------------------------------------------- | ------------------------ | ------------------------------------------------------------------------------------ |
| `readTemplateSettings`, `checkTemplateSettings`                         | `template-input.ts`      | Pure, bounded validation of template settings                                        |
| `TestTemplates`                                                         | `test-templates.ts`      | Template create, draft edit, new draft, publish, admin and student lists             |
| `hasExamPermission`                                                     | `test-templates.ts`      | Global or exam-scoped exam permission check with row locks                           |
| `TestGenerator.generate/get`, `snapshotHash`, `SELECTION_VERSION`       | `test-generation.ts`     | Seeded selection, snapshot insert, owner-only read                                   |
| `Attempts.start/get/save`, `requestHash`, `SAVE_GRACE_SECONDS`          | `attempts.ts`            | Start or resume, restore, idempotent revision-checked saves with the server deadline |
| `scoreAttempt`, `accuracyPercent`, `SCORING_VERSION`                    | `scoring.ts`             | Pure, versioned single-choice scorer                                                 |
| `Results.submit/result/review`, `timeTakenSeconds`                      | `results.ts`             | Score once on submit, stored result, post-submission review                          |
| `readResponse`                                                          | `attempts.controller.ts` | Strict save-body parsing                                                             |
| `AdminTestTemplatesController`, `TestsController`, `AttemptsController` | `*.controller.ts`        | HTTP routes                                                                          |

## Rules

- Templates are exam configuration: `exam.configure` edits, `exam.publish` publishes; global or exam-scoped grants count. Outside your grants, templates answer 404.
- Publishing checks each section's `subjectCode` against the subjects of the exam's newest published curriculum. Published template versions are immutable (trigger); changes go into a new draft version.
- Generation uses the newest published template version. It selects published `single-choice` questions whose topic sits under the section's subject code, ordered by `md5(seed || question_version_id)`. Change `SELECTION_VERSION` whenever this rule changes.
- A shortage in any section fails the whole request with `insufficient-questions`; nothing is stored, questions are never repeated and the template is never relaxed.
- Tests and items are append-only and may contain only published question versions (triggers). Test views never include answer keys; never reuse question-bank admin views here.
- `Idempotency-Key` retries return the same test (200); the same key with another template is `409 idempotency-key-reused`.
- Template changes, generation and attempt start write audit rows in the same transaction; answer saves are not audited.
- An attempt belongs to the test's owner (foreign key). The deadline is set by the server clock at start and never changes. Saves after the deadline plus grace are refused by the service and by a trigger.
- A save locks the attempt row, so one student's saves run one at a time. Check order: same `Idempotency-Key` (replay, even after the deadline, or `idempotency-key-reused`), deadline, `expectedRevision`, option. Only the latest key per question is remembered.
- Attempt, result and review responses are `Cache-Control: no-store`.
- Scoring runs once, in the submit transaction, from `test_item` and `question_answer_key`; results are append-only and a submitted attempt is final. Change `SCORING_VERSION` when scoring rules change.
- Answer keys reach students only through `GET /attempts/{id}/review`, after submission.

## Data

`test_template`, `test_template_version`, `test`, `test_item` (migration 0011); `attempt`, `attempt_response` (migration 0012); `attempt_result`, `attempt_item_score` (migration 0013). See [`DATABASE_DESIGN.md`](../../../../../DATABASE_DESIGN.md#311-test-templates-and-generated-tests-0011_test_generationsql).

## Tests

- Unit and contract: `test/test-delivery.test.mjs`, `test/attempts.test.mjs`, `test/scoring.test.mjs`
- Database: `test-db/test-generation.test.mjs`, `test-db/test-attempts.test.mjs`, `test-db/test-scoring.test.mjs`
- Traceability: [`docs/testing/test-map.md`](../../../../../docs/testing/test-map.md) (REQ-003 AC-1 to AC-4, REQ-008 AC-4)

## Open work

Backlog TS-4 and TS-5 in [`BACKLOG.md`](../../../../../BACKLOG.md): web integration, E2E. TS-1 follow-ups: test history, difficulty/chapter/PYQ rules, per-user generation limits, entitlements, template admin screens. TS-2 follow-ups: decided pause/deadline/attempt-limit rules, `visited` flags and offline operation logs, save rate limits. TS-3 follow-ups: audited recalculation, scheduled auto-submit, explanations in review, scored-attempt analytics events, scorers for more question types.
