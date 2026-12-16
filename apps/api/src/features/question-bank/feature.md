# Feature: Question bank

**Requirements:** [REQ-002 Exam and question content](../../../../../docs/requirements/REQ-002-exam-and-question-content.md), part of [REQ-008](../../../../../docs/requirements/REQ-008-security-authorization-and-audit.md)
**Status:** Internal single-choice draft repository, tested; no HTTP endpoints, review or publication yet.
**Contract:** planned admin endpoints in [`docs/api/v1.md` §15.2](../../../../../docs/api/v1.md#152-endpoint-inventory)

**Wiring:** `QuestionBankModule` (`question-bank.module.ts`) registers the services as Nest providers built from the shared `Database.pool` (TD-2).

## Public surface (today)

| Export                                                                          | File                        | Purpose                                                          |
| ------------------------------------------------------------------------------- | --------------------------- | ---------------------------------------------------------------- |
| `validateSingleChoiceQuestion(content, answerKey)`                              | `single-choice.ts`          | Pure validation of stem, options and answer key                  |
| `QuestionDraftRepository.create(actorId, input)`                                | `question-drafts.ts`        | Transactional insert of question, version 1 draft and answer key |
| `QuestionDraftRepository.update(actorId, versionId, expectedRevision, content)` | `question-drafts.ts`        | Revision-checked edit (optimistic concurrency)                   |
| `requireQuestionAuthorAccess(client, actorId, examId)`                          | `question-author-access.ts` | Exam-scoped `question.author` check with row locks               |

## Rules

- Only `single-choice` and `draft` are allowed (enforced by DB constraints).
- The actor must be an active user with `question.author` granted for that exam; global grants do not count.
- Answer keys live in `question_answer_key`, separate from content, and are never returned to students.
- `actorId` must come from verified server-side authentication, never from request input.
- Create and update write `question.draft.created` / `question.draft.updated` audit rows in the same transaction; the answer key is never put in audit details.

## Data

`question`, `question_version`, `question_answer_key`. See [`DATABASE_DESIGN.md`](../../../../../DATABASE_DESIGN.md#33-question-drafts-0003_question_draftssql).

## Tests

- Unit: `test/single-choice.test.mjs`, `test/question-drafts.test.mjs`
- Database: `test-db/question-drafts.test.mjs`
- Traceability: [`docs/testing/test-map.md`](../../../../../docs/testing/test-map.md) (REQ-002 AC-2, REQ-008 AC-1)

## Open work

Backlog CT-2 to CT-7 in [`BACKLOG.md`](../../../../../BACKLOG.md): admin endpoints, taxonomy mapping, review and publication, imports, more question types, PYQ provenance.
