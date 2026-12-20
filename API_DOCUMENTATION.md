# AspirIQ API Documentation

**Contract source of truth:** [`docs/api/v1.md`](docs/api/v1.md), which holds the endpoint inventory, request/response examples, error format, authentication flow and authorization model. Event contracts are in [`docs/api/events.md`](docs/api/events.md). This page is the entry point and records what is **live** today. Update it in every PR that adds, changes or removes a route.

## Base URL and conventions

| Item | Value |
|---|---|
| Base path | `/api/v1` |
| Local base URL | `http://localhost:3000/api/v1` |
| Interactive docs (generated) | `http://localhost:3000/api/docs` |
| OpenAPI JSON (generated) | `http://localhost:3000/api/docs/openapi.json` |
| IDs / timestamps | UUID; ISO 8601 UTC |
| Success envelope | `{ "data": ... }` |
| Error envelope | `{ "error": { "code", "message", "details"?, "correlationId" } }` |
| Correlation ID | Send `X-Request-Id` (8–128 characters from `A-Z a-z 0-9 . _ : -`) to supply your own; otherwise the API generates a UUID. Every response returns it in `X-Request-Id`, and error bodies carry it as `correlationId` |

## Implemented endpoints

| Method | Path | Auth | Responses | Notes |
|---|---|---|---|---|
| GET | `/health/live` | Public | `200 {"data":{"status":"ok"}}` | Process liveness only; no dependency checks |
| GET | `/health/ready` | Public | `200 {"data":{"status":"ok"}}`, `503` error envelope | Runs `SELECT 1` against PostgreSQL with 1 s timeouts; `503` if `DATABASE_URL` is unset or the database does not respond. Redis is not checked |
| POST | `/auth/register` | Public, only when `AUTH_ENABLED=true` (else `404`) | `202 {"data":{"status":"accepted"}}`; `422 validation-error`; `429 rate-limited` with `Retry-After`; `503` if rate limiting is unavailable | Body `{"email"}` only. Same response whether or not the address exists; the account work and email happen after the response. New or pending addresses get a verification email; active ones get nothing |
| POST | `/auth/verify-email` | Public, only when `AUTH_ENABLED=true` (else `404`) | `200 {"data":{"status":"verified"}}`; `400 verification-failed`; `422 validation-error`; `429`; `503` | Body `{"token","displayName","password"}` only. Single-use token; activates the account with the `student` role. Rate limited per IP before any password hashing |
| POST | `/auth/login` | Public, only when `AUTH_ENABLED=true` (else `404`) | `200 {"data":{"accessToken","accessTokenExpiresAt","refreshToken","refreshTokenExpiresAt","tokenType":"Bearer"}}` with `Cache-Control: no-store`; `401 invalid-credentials`; `422`; `429`; `503` | Body `{"email","password"}` only. Wrong password, unknown, pending and disabled accounts all get the same 401. Rate limited per IP and per address; password hashing is concurrency-capped. Opaque tokens ([ADR 0006](docs/decisions/0006-opaque-access-tokens.md)) |
| POST | `/auth/refresh` | Public, only when `AUTH_ENABLED=true` | `200` same shape as login, `Cache-Control: no-store`; `401 invalid-refresh-token`; `422`; `429`; `503` | Body `{"refreshToken"}` only. Rotates: the presented token stops working and the new pair keeps the session's original expiry. Reusing a used token revokes the whole session (both tokens) |
| POST | `/auth/logout` | Bearer access token | `204`; `401` | Revokes the current session (this device) |
| GET | `/me/sessions` | Bearer access token | `200 {"data":[{"id","createdAt","lastUsedAt","expiresAt","current"}]}`; `401` | Your live sessions, newest first. `id` stays the same across refreshes |
| DELETE | `/me/sessions/{sessionId}` | Bearer access token | `204`; `404 not-found`; `401` | Revokes one of your sessions. Another user's session ID gives the same 404 as an unknown one |
| GET | `/auth/me` | `Authorization: Bearer <accessToken>`, only when `AUTH_ENABLED=true` | `200 {"data":{"id","displayName","email","roles"}}`; `401 unauthorized` with `WWW-Authenticate: Bearer` | Actor resolved server-side from an unrevoked, unexpired session of an active user |
| GET | `/exams` | Public | `200 {"data":[{"id","code","version","title","locale","config","publishedAt"}]}` | Active exams with their newest published version, by code. Drafts never appear |
| GET | `/exams/{examId}` | Public | `200` one exam as above; `404` | `404` for unknown, malformed or unpublished IDs |
| GET | `/exams/{examId}/curriculum` | Public | `200 {"data":{"examId","version","subjects":[{"id","nodeType","code","name","children":[...]}]}}`; `404` | Subject → chapter → topic tree of the newest published version |
| GET | `/test-templates?examId=` | Bearer access token | `200 {"data":[template view]}`; `422` | Newest published version of each template of an active exam. Template view: `{"id","examId","code","versionId","version","status","title","mode","durationSeconds","marksCorrect","marksIncorrect","questionCount","sections":[{"subjectCode","questionCount"}],"publishedAt","updatedAt"}` |
| POST | `/tests` | Bearer access token | `201 {"data":{"testId","templateId","templateVersion","examId","title","questionCount","durationSeconds","selectionVersion","generatedAt"}}`; `200` same body for a repeated `Idempotency-Key`; `404` (unknown or unpublished template); `409 insufficient-questions` (details `{"field":"sections.<subjectCode>","issue":"needs-N-has-M"}`), `409 idempotency-key-reused`; `422` | Body `{"templateId"}`. Optional header `Idempotency-Key` (`[A-Za-z0-9_-]{8,128}`). Stores an immutable snapshot; nothing is stored on a shortage |
| GET | `/tests/{testId}` | Bearer; owner only | `200 {"data":{...receipt,"items":[{"position","questionVersionId","sectionCode","marks","negativeMarks","type","stem","options":[{"id","text"}]}]}}`; `404` | **No answer keys.** Other users' tests answer 404 |
| POST | `/tests/{testId}/attempts` | Bearer; test owner | `201 {"data":{"attemptId","testId","status","startedAt","deadlineAt","serverTime"}}`; `200` same body for the existing attempt; `404` | Starts the attempt or resumes it. **Placeholder rules:** one attempt per test, no pause, deadline = start + test duration. `Cache-Control: no-store` |
| GET | `/attempts/{attemptId}` | Bearer; owner only | `200 {"data":{...attempt,"responses":[{"questionVersionId","answer":{"selectedOptionId"}\|null,"markedForReview","revision","savedAt"}]}}`; `404` | `status` is `in_progress` or `expired` (server clock). `no-store` |
| PUT | `/attempts/{attemptId}/responses/{questionVersionId}` | Bearer; owner only | `200 {"data":{...response,"replayed"}}`; `404`; `409 revision-conflict` (details `{"field":"expectedRevision","issue":"current-N"}`), `409 attempt-expired`, `409 idempotency-key-reused`; `422` (incl. `answer.selectedOptionId` `unknown-option`) | Required header `Idempotency-Key` (`[A-Za-z0-9_-]{8,128}`). Body `{"expectedRevision","answer":{"selectedOptionId"}\|null,"markedForReview"}`; `expectedRevision` is 0 for the first save. Replaces the whole answer. Accepted until 15 s after the deadline (placeholder). `no-store` |
| POST | `/attempts/{attemptId}/submit` | Bearer; owner only | `200 {"data":{result,"replayed"}}`; `404` | Scores once from the stored snapshot. Result: `{"attemptId","testId","scoringVersion","score","maxScore","correctCount","incorrectCount","skippedCount","accuracyPercent","timeTakenSeconds","sections":[{"sectionCode","score","maxScore","correctCount","incorrectCount","skippedCount","accuracyPercent"}],"submittedAt","submitReason","scoredAt"}`. `accuracyPercent` is correct ÷ answered as a whole percent rounded half up (**placeholder**), `null` when nothing was answered. Repeats return the stored result. `no-store` |
| GET | `/attempts/{attemptId}/result` | Bearer; owner only | `200 {"data":result}`; `404`; `409 attempt-in-progress` | An attempt past its deadline (plus grace) is submitted now with `submitReason` `expired` (**placeholder**). `no-store` |
| GET | `/attempts/{attemptId}/review` | Bearer; owner only | `200 {"data":{"attemptId","items":[{"position","questionVersionId","sectionCode","marks","negativeMarks","stem","options","selectedOptionId","correctOptionId","outcome","awarded"}]}}`; `404`; `409 attempt-in-progress` | The only route that returns answer keys to students, and only after submission (**placeholder** policy). `no-store` |
| GET | `/admin/exams` | Bearer; `exam.configure` or `exam.publish` grant | `200 {"data":[{"id","code","status","latestVersion","publishedVersion","draftVersion"}]}` | Only exams in your grants (global grants see all) |
| POST | `/admin/exams` | Bearer; **global** `exam.configure` | `201` version view; `403`; `409 code-taken`; `422` | Body `{"code","title","locale"}`. Creates the exam and draft version 1. Code like `NEET_UG` |
| POST | `/admin/exams/{examId}/versions` | Bearer; `exam.configure` | `201` version view; `404`; `409 draft-exists` | Copies the latest version's title, locale, config and tree into a new draft |
| GET | `/admin/exams/{examId}/versions/{version}` | Bearer; `exam.configure` or `exam.publish` | `200 {"data":{"examId","examCode","version","status","title","locale","config","publishedAt","nodes":[...]}}`; `404` | The "version view": flat node list with `parentId` and `sortOrder` |
| PATCH | `/admin/exams/{examId}/versions/{version}` | Bearer; `exam.configure` | `200` version view; `404`; `409 version-published`; `422` | Body: any of `{"title","locale","config"}`. `config` allows only `questionTypes` from registered types (`single-choice`) |
| POST | `/admin/exams/{examId}/versions/{version}/nodes` | Bearer; `exam.configure` | `201 {"data":{node}}`; `404`; `409 version-published`, `node-code-taken`, `node-limit`; `422` | Body `{"nodeType","code","name","parentId"?,"sortOrder"?}`. `subject` at the root, `chapter` under a subject, `topic` under a chapter |
| PATCH | `/admin/exams/{examId}/versions/{version}/nodes/{nodeId}` | Bearer; `exam.configure` | `200 {"data":{node}}`; `404`; `409`; `422` | Body: any of `{"name","sortOrder"}`. Nodes cannot be moved |
| DELETE | `/admin/exams/{examId}/versions/{version}/nodes/{nodeId}` | Bearer; `exam.configure` | `204`; `404`; `409 node-has-children` or `version-published` | Leaf nodes only |
| POST | `/admin/exams/{examId}/versions/{version}/publish` | Bearer; `exam.publish` | `200` version view; `404`; `409 version-published`; `422` (missing `questionTypes` or no subject) | Makes the version immutable and the exam `active`. Recorded in `audit_event` |
| GET | `/admin/questions?examId=&topicNodeId=&status=` | Bearer; exam-scoped `question.author`, `question.review` or `question.publish` | `200 {"data":[{"id","stableCode","versionId","revision","status","topicNodeId","stem","updatedAt"}]}`; `404`; `422` | Newest 100 by last edit. `status` is one of `draft`, `in_review`, `approved`, `published`, `retired`. **No answer keys** |
| POST | `/admin/questions` | Bearer; exam-scoped `question.author` | `201` draft view; `404`; `409 code-taken`; `422` (incl. `topicNodeId` `not-a-topic`) | Body `{"examId","stableCode","content":{"stem","options":[{"id","text"}]},"answerKey":{"correctOptionId"},"topicNodeId"?}`. 2–10 options; stem ≤ 10,000 and option text ≤ 2,000 characters; option IDs `[A-Za-z0-9_-]{1,16}` |
| GET | `/admin/questions/{questionId}` | Bearer; exam-scoped `question.author`, `question.review` or `question.publish` | `200 {"data":{"id","examId","stableCode","versionId","version","revision","status","type","topicNodeId","content","answerKey","createdAt","updatedAt"}}`; `404` | The "draft view" of the newest version. Includes the answer key, so content roles only |
| PATCH | `/admin/questions/{questionId}/draft` | Bearer; exam-scoped `question.author` | `200` draft view; `404`; `409 revision-conflict`, `409 invalid-status` (not a draft); `422` | Body `{"revision","content","answerKey","topicNodeId"?}` replaces content and key when `revision` matches. `topicNodeId`: omitted keeps it, `null` clears it |
| POST | `/admin/questions/{questionId}/submit` | Bearer; exam-scoped `question.author` | `200 {"data":{"id","versionId","version","revision","status"}}`; `404`; `409 revision-conflict`, `invalid-status`; `422` | Body `{"revision"}`. `draft → in_review`; content is frozen from here |
| POST | `/admin/questions/{questionId}/withdraw` | Bearer; exam-scoped `question.author` | `200` receipt as above; `404`; `409 invalid-status` | `in_review` or `approved → draft` |
| GET | `/admin/questions/{questionId}/reviews` | Bearer; exam-scoped `question.author`, `question.review` or `question.publish` | `200 {"data":[{"id","revision","reviewerId","decision","reason","createdAt"}]}`; `404` | Reviews of the newest version, oldest first |
| POST | `/admin/questions/{questionId}/reviews` | Bearer; exam-scoped `question.review` | `201` receipt plus `reviewId`; `404`; `409 revision-conflict`, `invalid-status`, `self-review`; `422` | Body `{"revision","decision":"approved"\|"rejected","reason"}` (reason 1–2,000 characters). Approve: `in_review → approved`; reject: back to `draft`. Anyone who created, last edited or submitted the version gets `self-review` |
| POST | `/admin/questions/{questionId}/publish` | Bearer; exam-scoped `question.publish` | `200` receipt; `404`; `409 invalid-status`, `already-published` | `approved → published`; the version becomes immutable |
| POST | `/admin/questions/{questionId}/retire` | Bearer; exam-scoped `question.retire` | `200` receipt; `404`; `409 invalid-status` | `published → retired`; retired versions never change |
| GET | `/admin/test-templates?examId=` | Bearer; `exam.configure` or `exam.publish` (global or exam-scoped) | `200 {"data":[template view]}`; `404`; `422` | Newest version of each template, drafts included |
| POST | `/admin/test-templates` | Bearer; `exam.configure` | `201` template view; `404`; `409 code-taken`; `422` | Body `{"examId","code","title","mode":"full"\|"subject","durationSeconds","marksCorrect","marksIncorrect","sections":[{"subjectCode","questionCount"}]}`. Code `^[A-Z][A-Z0-9_-]{1,63}$`; duration 60–14,400 s; marks 1–100 correct, 0–100 incorrect (deducted); 1–10 sections, 1–200 questions each, 300 total; `subject` mode has exactly one section |
| GET | `/admin/test-templates/{templateId}` | Bearer; `exam.configure` or `exam.publish` | `200` template view; `404` | Newest version |
| PATCH | `/admin/test-templates/{templateId}/draft` | Bearer; `exam.configure` | `200`; `404`; `409 no-draft`; `422` | Any of the settings fields |
| POST | `/admin/test-templates/{templateId}/drafts` | Bearer; `exam.configure` | `201`; `404`; `409 draft-exists` | New draft version copied from the published one |
| POST | `/admin/test-templates/{templateId}/publish` | Bearer; `exam.publish` | `200`; `404`; `409 no-draft`, `exam-not-published`; `422` (`sections[i].subjectCode` `unknown-subject`) | Every section must name a subject of the exam's newest published curriculum. Published versions never change |

Every "Bearer" endpoint answers `404` unless `AUTH_ENABLED=true`. Exam admin routes treat an exam outside your grants exactly like an unknown exam (`404`). Grants are given by SQL for now (see [`SETUP_GUIDE.md`](SETUP_GUIDE.md)); AZ-2 adds endpoints.

Example:

```http
GET /api/v1/health/ready
```

```json
{ "data": { "status": "ok" } }
```

## Error codes currently emitted

Default codes by status (`src/platform/http-exception.filter.ts`, per [`docs/api/v1.md` §15.5](docs/api/v1.md#155-error-format-and-status-codes)):

| HTTP status | `code` | `message` |
|---|---|---|
| 400 and unlisted 4xx | `request-error` | The request was not accepted. |
| 401 | `unauthorized` | Authentication is required or has expired. |
| 403 | `forbidden` | You do not have permission to do this. |
| 404 | `not-found` | The requested resource was not found. |
| 409 | `conflict` | The request conflicts with the current state of the resource. |
| 422 | `validation-error` | The request failed validation. |
| 429 | `rate-limited` | Too many requests. Try again later. |
| 503 | `service-unavailable` | The service is temporarily unavailable. Try again later. |
| other 5xx | `internal-error` | The request could not be completed. |

Endpoints that need a more specific code (for example `invalid-refresh-token`, or the exam catalog's `409` codes `code-taken`, `draft-exists`, `version-published`, `node-code-taken`, `node-has-children`, `node-limit`; questions add `revision-conflict`, `invalid-status`, `self-review`, `already-published`; tests add `insufficient-questions`, `idempotency-key-reused`, `no-draft`, `exam-not-published`, `attempt-expired`, `attempt-submitted`, `attempt-in-progress`; for `invalid-status` the `details` carry the current status) throw `ApiError(status, code, safeMessage, details?)` from `src/platform/api-error.ts`; `details` is a list of `{field, issue}`. Messages are fixed strings and never echo request data or exception text. `/health/ready` returned `internal-error` for 503 before #48; it now returns `service-unavailable`.

## Planned endpoints

About 22 endpoints are specified but **not implemented**. They cover authentication, profile and sessions, catalog, tests and attempts, analytics, readiness, tutor, bookmarks, notifications, leaderboards, offline sync and administration. See [`docs/api/v1.md` §15.2](docs/api/v1.md#152-endpoint-inventory). Delivery order follows [`BACKLOG.md`](BACKLOG.md): the auth endpoints come first (ID-1 to ID-4), then admin content (CT-1 to CT-3), then tests and attempts (TS-1 to TS-3).

## Internal services awaiting endpoints

These are implemented and tested but not reachable over HTTP. See [`SYSTEM_DESIGN.md`](SYSTEM_DESIGN.md) for their behaviour.

| Service | File | Future endpoint(s) |
|---|---|---|
| `Registration.createPending` | `apps/api/src/features/identity/registration.ts` | `POST /auth/register` |
| `EmailVerification.issue/reissue/verify` | `apps/api/src/features/identity/email-verification.ts` | `POST /auth/verify-email` (to be added to the contract) |
| `PasswordAuthentication.createSession` | `apps/api/src/features/identity/password-authentication.ts` | `POST /auth/login` |

## Rules for changing the API

1. Update [`docs/api/v1.md`](docs/api/v1.md) first or in the same PR; the runtime DTOs and generated OpenAPI must conform to it.
2. Add contract tests, including negative authorization tests, for each acceptance criterion the endpoint serves ([`docs/testing/test-map.md`](docs/testing/test-map.md)).
3. Never return raw tokens, password hashes or answer keys outside an approved policy.
4. Changes are additive within `v1`; breaking changes need a new version.
5. Update this page's "Implemented endpoints" table and [`CHANGELOG.md`](CHANGELOG.md).
