# Feature: Test delivery

**Requirements:** [REQ-003 Test delivery and scoring](../../../../../docs/requirements/REQ-003-test-delivery-and-scoring.md) AC-1, AC-2 and AC-3; [ADR 0003](../../../../../docs/decisions/0003-immutable-content-and-attempt-snapshots.md)
**Status:** Test templates and test generation (TS-1) and attempts with saved answers (TS-2), development only behind `AUTH_ENABLED`. Submission and scoring (TS-3) are not built yet. TS-2 uses **placeholder rules** until the Product Owner decides: one attempt per test, no pause, 15-second save grace (`SAVE_GRACE_SECONDS` and migration 0012's trigger).
**Contract:** `/admin/test-templates`, `/test-templates`, `/tests`, `/attempts` in [`API_DOCUMENTATION.md`](../../../../../API_DOCUMENTATION.md)

**Wiring:** `TestDeliveryModule` imports `IdentityModule` for the bearer guard and builds `TestTemplates`, `TestGenerator` and `Attempts` from the shared `Database.pool`.

## Public surface (today)

| Export                                                                  | File                     | Purpose                                                                              |
| ----------------------------------------------------------------------- | ------------------------ | ------------------------------------------------------------------------------------ |
| `readTemplateSettings`, `checkTemplateSettings`                         | `template-input.ts`      | Pure, bounded validation of template settings                                        |
| `TestTemplates`                                                         | `test-templates.ts`      | Template create, draft edit, new draft, publish, admin and student lists             |
| `hasExamPermission`                                                     | `test-templates.ts`      | Global or exam-scoped exam permission check with row locks                           |
| `TestGenerator.generate/get`, `snapshotHash`, `SELECTION_VERSION`       | `test-generation.ts`     | Seeded selection, snapshot insert, owner-only read                                   |
| `Attempts.start/get/save`, `requestHash`, `SAVE_GRACE_SECONDS`          | `attempts.ts`            | Start or resume, restore, idempotent revision-checked saves with the server deadline |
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
- Attempt responses are `Cache-Control: no-store`.

## Data

`test_template`, `test_template_version`, `test`, `test_item` (migration 0011); `attempt`, `attempt_response` (migration 0012). See [`DATABASE_DESIGN.md`](../../../../../DATABASE_DESIGN.md#311-test-templates-and-generated-tests-0011_test_generationsql).

## Tests

- Unit and contract: `test/test-delivery.test.mjs`, `test/attempts.test.mjs`
- Database: `test-db/test-generation.test.mjs`, `test-db/test-attempts.test.mjs`
- Traceability: [`docs/testing/test-map.md`](../../../../../docs/testing/test-map.md) (REQ-003 AC-1, AC-2, AC-3)

## Open work

Backlog TS-3 to TS-5 in [`BACKLOG.md`](../../../../../BACKLOG.md): submission, scoring and results, web integration, E2E. TS-1 follow-ups: test history, difficulty/chapter/PYQ rules, per-user generation limits, entitlements, template admin screens. TS-2 follow-ups: decided pause/deadline/attempt-limit rules, `visited` flags and offline operation logs, save rate limits.
