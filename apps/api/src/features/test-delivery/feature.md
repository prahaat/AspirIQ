# Feature: Test delivery

**Requirements:** [REQ-003 Test delivery and scoring](../../../../../docs/requirements/REQ-003-test-delivery-and-scoring.md) AC-1 and AC-2; [ADR 0003](../../../../../docs/decisions/0003-immutable-content-and-attempt-snapshots.md)
**Status:** Test templates and test generation (TS-1), development only behind `AUTH_ENABLED`. Attempts (TS-2) and scoring (TS-3) are not built yet.
**Contract:** `/admin/test-templates`, `/test-templates`, `/tests` in [`API_DOCUMENTATION.md`](../../../../../API_DOCUMENTATION.md)

**Wiring:** `TestDeliveryModule` imports `IdentityModule` for the bearer guard and builds `TestTemplates` and `TestGenerator` from the shared `Database.pool`.

## Public surface (today)

| Export                                                            | File                 | Purpose                                                                  |
| ----------------------------------------------------------------- | -------------------- | ------------------------------------------------------------------------ |
| `readTemplateSettings`, `checkTemplateSettings`                   | `template-input.ts`  | Pure, bounded validation of template settings                            |
| `TestTemplates`                                                   | `test-templates.ts`  | Template create, draft edit, new draft, publish, admin and student lists |
| `hasExamPermission`                                               | `test-templates.ts`  | Global or exam-scoped exam permission check with row locks               |
| `TestGenerator.generate/get`, `snapshotHash`, `SELECTION_VERSION` | `test-generation.ts` | Seeded selection, snapshot insert, owner-only read                       |
| `AdminTestTemplatesController`, `TestsController`                 | `*.controller.ts`    | HTTP routes                                                              |

## Rules

- Templates are exam configuration: `exam.configure` edits, `exam.publish` publishes; global or exam-scoped grants count. Outside your grants, templates answer 404.
- Publishing checks each section's `subjectCode` against the subjects of the exam's newest published curriculum. Published template versions are immutable (trigger); changes go into a new draft version.
- Generation uses the newest published template version. It selects published `single-choice` questions whose topic sits under the section's subject code, ordered by `md5(seed || question_version_id)`. Change `SELECTION_VERSION` whenever this rule changes.
- A shortage in any section fails the whole request with `insufficient-questions`; nothing is stored, questions are never repeated and the template is never relaxed.
- Tests and items are append-only and may contain only published question versions (triggers). Test views never include answer keys; never reuse question-bank admin views here.
- `Idempotency-Key` retries return the same test (200); the same key with another template is `409 idempotency-key-reused`.
- Template changes and generation write audit rows in the same transaction.

## Data

`test_template`, `test_template_version`, `test`, `test_item` (migration 0011). See [`DATABASE_DESIGN.md`](../../../../../DATABASE_DESIGN.md#311-test-templates-and-generated-tests-0011_test_generationsql).

## Tests

- Unit and contract: `test/test-delivery.test.mjs`
- Database: `test-db/test-generation.test.mjs`
- Traceability: [`docs/testing/test-map.md`](../../../../../docs/testing/test-map.md) (REQ-003 AC-1, AC-2)

## Open work

Backlog TS-2 to TS-5 in [`BACKLOG.md`](../../../../../BACKLOG.md): attempts and deadlines, scoring and results, web integration, E2E. TS-1 follow-ups: test history, difficulty/chapter/PYQ rules, per-user generation limits, entitlements, template admin screens.
