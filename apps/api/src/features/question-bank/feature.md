# Feature: Question bank

**Requirements:** [REQ-002 Exam and question content](../../../../../docs/requirements/REQ-002-exam-and-question-content.md), part of [REQ-008](../../../../../docs/requirements/REQ-008-security-authorization-and-audit.md)
**Status:** Single-choice drafts with an admin API (CT-2) and review, publication and retirement (CT-3), development only behind `AUTH_ENABLED`.
**Contract:** `/admin/questions` in [`API_DOCUMENTATION.md`](../../../../../API_DOCUMENTATION.md) and [`docs/api/v1.md` §15.2](../../../../../docs/api/v1.md#152-endpoint-inventory)

**Wiring:** `QuestionBankModule` (`question-bank.module.ts`) imports `IdentityModule` for the bearer guard, registers `AdminQuestionsController`, and builds the repository from the shared `Database.pool` (TD-2).

## Public surface (today)

| Export                                                                           | File                            | Purpose                                                          |
| -------------------------------------------------------------------------------- | ------------------------------- | ---------------------------------------------------------------- |
| `validateSingleChoiceQuestion(content, answerKey)`                               | `single-choice.ts`              | Pure validation of stem, options and answer key                  |
| `QuestionDraftRepository.create(actorId, input)`                                 | `question-drafts.ts`            | Transactional insert of question, version 1 draft and answer key |
| `QuestionDraftRepository.update(actorId, versionId, expectedRevision, content)`  | `question-drafts.ts`            | Revision-checked edit (optimistic concurrency)                   |
| `QuestionDraftRepository.get/list/draftVersionId`                                | `question-drafts.ts`            | Author reads (with key) and list (without key)                   |
| `AdminQuestionsController`, `readDraft()`                                        | `admin-questions.controller.ts` | HTTP routes and bounded input parsing                            |
| `requireQuestionAuthorAccess(client, actorId, examId)`                           | `question-author-access.ts`     | Exam-scoped `question.author` check with row locks               |
| `requireQuestionPermission(client, actorId, examId, permission \| permission[])` | `question-author-access.ts`     | Exam-scoped check for any of the given question permissions      |
| `QuestionWorkflow.submit/withdraw/review/publish/retire/reviews`                 | `question-workflow.ts`          | Status transitions with separation of duties and audit           |

## Rules

- Only `single-choice` is allowed. Statuses: `draft → in_review → approved → published → retired`; withdraw or reject returns to `draft` (enforced by the `question_version_lifecycle` trigger, migration 0010).
- Content, answer key and revision change only in `draft`; published and retired versions are immutable; at most one published version per question.
- Review, publish and retire need exam-scoped `question.review`, `question.publish`, `question.retire`. Whoever created, last edited or submitted a version cannot review it (`409 self-review`). Reviews are append-only in `question_review`; reasons never go into audit details.
- The actor must be an active user with `question.author` granted for that exam; global grants do not count.
- Answer keys live in `question_answer_key`, separate from content, and are never returned to students.
- `actorId` must come from verified server-side authentication, never from request input.
- A draft may map to one `topic` node of the exam's newest published curriculum (`topic_node_id`, migration 0009). A trigger also refuses a node from another exam.
- Stable codes are unique per exam (`409 code-taken`). Edits replace content and key and need the current `revision` (`409 revision-conflict`).
- The draft view includes the answer key; never reuse it for student routes.
- Create and update write `question.draft.created` / `question.draft.updated` audit rows in the same transaction; the answer key is never put in audit details.

## Data

`question`, `question_version` (with `topic_node_id` and lifecycle columns), `question_answer_key`, `question_review`; seeds in migrations 0009 and 0010. See [`DATABASE_DESIGN.md`](../../../../../DATABASE_DESIGN.md#33-question-drafts-0003_question_draftssql).

## Tests

- Unit: `test/single-choice.test.mjs`, `test/question-drafts.test.mjs`, `test/admin-questions.test.mjs`, `test/question-workflow.test.mjs`
- Database: `test-db/question-drafts.test.mjs`, `test-db/question-authoring.test.mjs`, `test-db/question-review.test.mjs`
- Traceability: [`docs/testing/test-map.md`](../../../../../docs/testing/test-map.md) (REQ-002 AC-2 and AC-4, REQ-008 AC-1)

## Open work

Backlog CT-4 to CT-7 in [`BACKLOG.md`](../../../../../BACKLOG.md): admin screens, imports, more question types, PYQ provenance. CT-2 follow-ups: pagination, re-mapping after a new curriculum version. CT-3 follow-ups: new version from a published question, student read path (TS-1), rejection notifications.
