# Feature: Exam catalog

**Requirements:** [REQ-002 Exam and question content](../../../../../docs/requirements/REQ-002-exam-and-question-content.md) AC-1 (configuration part), part of [REQ-008](../../../../../docs/requirements/REQ-008-security-authorization-and-audit.md)
**Status:** Backlog CT-1, development only. Admin endpoints need a bearer token, so they answer 404 unless `AUTH_ENABLED=true`. Public catalog reads are always on and list only published exams.
**Contract:** [`docs/api/v1.md` §15.2](../../../../../docs/api/v1.md#152-endpoint-inventory)

**Wiring:** `ExamCatalogModule` (`exam-catalog.module.ts`) imports `IdentityModule` for `AccessTokenGuard` and builds `ExamCatalog` from the shared `Database.pool`.

## Public surface (today)

| Export                                         | File                        | Purpose                                                          |
| ---------------------------------------------- | --------------------------- | ---------------------------------------------------------------- |
| `ExamsController`                              | `exams.controller.ts`       | `GET /exams`, `GET /exams/{id}`, `GET /exams/{id}/curriculum`    |
| `AdminExamsController`                         | `admin-exams.controller.ts` | `/admin/exams` create, draft versions, curriculum nodes, publish |
| `ExamCatalog`                                  | `exam-catalog.ts`           | Transactional repository with exam-scoped permission checks      |
| `NODE_TYPES`, `QUESTION_TYPES`                 | `capabilities.ts`           | Capability registry stub (ADR 0002, Proposed)                    |
| `validateExamConfig(value)`, `publishIssues()` | `capabilities.ts`           | Config validation and publish-readiness rules                    |
| `FieldReader`, `parseVersion`, `isUuid`        | `catalog-input.ts`          | Strict request field parsing that collects issues into one 422   |

## Rules

- Permissions `exam.configure` and `exam.publish` come from a grant that is either **global** or scoped to that exam. Unlike `question.author`, a global grant counts, because creating a new exam needs one (there is no exam ID to scope to yet).
- Migration 0007 seeds the roles `exam_administrator` (configure) and `exam_publisher` (publish). Nobody gets them automatically; grants stay manual until AZ-2.
- Exams outside the caller's grants answer 404, the same as unknown exams. Creating an exam without a global grant answers 403.
- Node types are registered: `subject` (root), `chapter` (under a subject), `topic` (under a chapter). At most 5,000 nodes per version. A node with children cannot be deleted. Nodes cannot be moved; delete and re-add instead.
- `config` accepts only `questionTypes`, drawn from registered types (today only `single-choice`). Unknown keys and unregistered types are rejected.
- Publishing needs at least one question type and one subject. It sets the version to `published` (immutable by trigger) and the exam to `active`.
- One draft per exam (unique index). A new draft copies the latest version's title, locale, config and tree with fresh node IDs.
- The public catalog serves the newest published version of each active exam. Drafts never appear there.
- Every change (create, new draft, version edit, node add/edit/delete, publish) writes an `audit_event` row in the same transaction (AZ-1).

## Data

`exam`, `exam_version`, `exam_node` (migration 0001) plus 0007 seeds and the one-draft index. See [`DATABASE_DESIGN.md`](../../../../../DATABASE_DESIGN.md).

## Tests

- Unit: `test/exam-catalog.test.mjs` (registry, input, repository with a scripted pool, HTTP contract)
- Database: `test-db/exam-configuration.test.mjs` (end-to-end flow, grant scoping, incomplete publish, concurrent drafts), `test-db/exam-catalog.test.mjs` (schema triggers)
- Traceability: [`docs/testing/test-map.md`](../../../../../docs/testing/test-map.md) (REQ-002 AC-1)

## Open work

- AZ-2 grant endpoints (audited).
- More config (scoring, test templates, difficulty labels) as capabilities land with TS-1 and CT-6.
- Admin screens (CT-4).
