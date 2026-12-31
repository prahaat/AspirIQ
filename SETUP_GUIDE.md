# AspirIQ Setup Guide

How to get a working development environment. The command reference also lives in [`README.md`](README.md#run-locally); keep both in step.

## 1. Prerequisites

| Tool | Version | Needed for |
|---|---|---|
| Git | any recent | All |
| Node.js | 24.16.0 (CI pin; API `engines` requires `>=24 <25`) | API, web, mobile |
| npm | 11.x (11.13.0 used locally) | All JS packages |
| Docker with Compose v2 | recent | Local PostgreSQL, Redis and API |
| PostgreSQL client (optional) | 17 | Inspecting the database |
| Python | 3.x | Doc checker and pipeline tooling tests |
| Android: Java 17 + Android SDK | — | Native mobile builds / preview APK |
| iOS: Xcode (macOS) | — | Native iOS builds |

Each app has its own `package.json` and lockfile; there is no root workspace. Always use `npm ci`.

## 2. Clone

```bash
git clone https://github.com/prahaat/AspirIQ.git
cd AspirIQ
```

## 3. Backend with Docker Compose (recommended)

```bash
cp .env.example .env            # PowerShell: Copy-Item .env.example .env
docker compose up --build -d
docker compose exec api npm run db:migrate
curl http://localhost:3000/api/v1/health/ready
```

- Ports bind to `127.0.0.1` only: API 3000, PostgreSQL 5432, Redis 6379 (override via `.env`).
- `.env.example` values are for local use only. Never reuse them anywhere else and never commit `.env`.
- `docker compose down` keeps data; `docker compose down -v` deletes the database and Redis volumes.
- Redis is started and passed as `REDIS_URL`, but nothing uses it yet.

## 4. API on the host

```bash
cd apps/api
npm ci
npm run build
DATABASE_URL=postgresql://aspiriq_dev:<password>@localhost:5432/aspiriq_dev npm run db:migrate
DATABASE_URL=... npm start
```

| Variable | Default | Meaning |
|---|---|---|
| `PORT` | 3000 | Integer 1–65535 |
| `DATABASE_URL` | unset | Required for readiness and migrations. Must be a `postgres://` or `postgresql://` URL that names a database |
| `DATABASE_POOL_MAX` | 10 | Integer 1–100; size of the single shared PostgreSQL pool |
| `NODE_ENV` | unset | `development`, `test` or `production` when set. `production` together with `AUTH_ENABLED=true` aborts startup on purpose |
| `AUTH_ENABLED` | unset | `true` or `false`. `true` turns on the registration endpoints (local development only; refused in production) |
| `REDIS_URL` | unset | `redis://` or `rediss://`. Needed by the auth rate limiter; without it the auth endpoints answer 503 (fail closed) |
| `EMAIL_ADAPTER` | `none` | `none` or `dev-mailbox`. `dev-mailbox` writes messages as files and is refused when `NODE_ENV=production` |
| `DEV_MAILBOX_DIR` | `.dev-mailbox` | Folder the dev mailbox writes to (git-ignored) |
| `PUBLIC_WEB_URL` | `http://localhost:3001` | `http(s)` base for links in emails |
| `AUTH_VERIFICATION_TTL_SECONDS` | 3600 | 300–86,400. Placeholder, not approved policy (E0-4) |
| `AUTH_PASSWORD_MIN_LENGTH` | 8 | 8–128 characters. Placeholder |
| `AUTH_RATE_LIMIT_WINDOW_SECONDS` | 3600 | 60–86,400. Placeholder |
| `AUTH_REGISTER_LIMIT_PER_IP` | 10 | 1–1000 per window. Placeholder |
| `AUTH_REGISTER_LIMIT_PER_EMAIL` | 3 | 1–100 per window. Placeholder |
| `AUTH_VERIFY_LIMIT_PER_IP` | 20 | 1–1000 per window. Placeholder |
| `AUTH_LOGIN_LIMIT_PER_IP` | 20 | 1–1000 per window. Placeholder |
| `AUTH_LOGIN_LIMIT_PER_EMAIL` | 5 | 1–100 per window. Placeholder |
| `AUTH_ACCESS_TOKEN_TTL_SECONDS` | 900 | 60–3600. Placeholder |
| `AUTH_SESSION_TTL_SECONDS` | 1209600 (14 days) | 3600–2,592,000. Placeholder |
| `AUTH_HASH_CONCURRENCY` | 4 | 1–64 password hashes at once (match the libuv thread pool) |
| `AUTH_HASH_QUEUE` | 16 | 0–1000 hashes waiting; beyond this the API answers 503 |
| `AUTH_REFRESH_LIMIT_PER_IP` | 60 | 1–10,000 refreshes per window. Placeholder |

The API validates these keys at startup (`src/platform/config.ts`). An invalid value stops startup with an error that names the key but never prints the value.

### Try registration locally

Development only. With PostgreSQL migrated and Redis running (`docker compose up postgres redis`):

```bash
cd apps/api
AUTH_ENABLED=true EMAIL_ADAPTER=dev-mailbox REDIS_URL=redis://:<redis-password>@localhost:6379/0 \
  DATABASE_URL=postgresql://aspiriq_dev:<password>@localhost:5432/aspiriq_dev npm start
curl -X POST localhost:3000/api/v1/auth/register -H 'content-type: application/json' -d '{"email":"me@example.test"}'
# Open the newest file in apps/api/.dev-mailbox and copy the token, then:
curl -X POST localhost:3000/api/v1/auth/verify-email -H 'content-type: application/json' \
  -d '{"token":"<token>","displayName":"Me","password":"a long passphrase"}'
curl -X POST localhost:3000/api/v1/auth/login -H 'content-type: application/json' \
  -d '{"email":"me@example.test","password":"a long passphrase"}'
# Copy data.accessToken, then:
curl localhost:3000/api/v1/auth/me -H 'authorization: Bearer <accessToken>'
curl localhost:3000/api/v1/me/sessions -H 'authorization: Bearer <accessToken>'
curl -X POST localhost:3000/api/v1/auth/refresh -H 'content-type: application/json' -d '{"refreshToken":"<refreshToken>"}'
curl -X POST localhost:3000/api/v1/auth/logout -H 'authorization: Bearer <accessToken>'
```

There are no web sign-up or sign-in pages yet, so the emailed link has nowhere to open.

### Configure an exam locally

Development only, after signing in as above. Grant yourself the exam roles by SQL (AZ-2 will add endpoints), then build and publish a curriculum:

```bash
psql "$DATABASE_URL" -c "INSERT INTO user_role (user_id, role_id)
  SELECT i.user_id, r.id FROM user_identity i, role r
  WHERE i.email = 'me@example.test' AND r.code IN ('exam_administrator', 'exam_publisher')"
H='authorization: Bearer <accessToken>'; J='content-type: application/json'
curl -X POST localhost:3000/api/v1/admin/exams -H "$H" -H "$J" -d '{"code":"NEET_UG","title":"NEET UG","locale":"en-IN"}'
# Copy data.examId, then:
curl -X PATCH localhost:3000/api/v1/admin/exams/<examId>/versions/1 -H "$H" -H "$J" -d '{"config":{"questionTypes":["single-choice"]}}'
curl -X POST localhost:3000/api/v1/admin/exams/<examId>/versions/1/nodes -H "$H" -H "$J" -d '{"nodeType":"subject","code":"PHY","name":"Physics"}'
curl -X POST localhost:3000/api/v1/admin/exams/<examId>/versions/1/publish -H "$H"
curl localhost:3000/api/v1/exams/<examId>/curriculum
```

A global grant (as above) covers every exam. For one exam only, set `scope_type = 'exam'` and `scope_id = '<examId>'` on the `user_role` row.

### Author a question locally

Question authoring needs an **exam-scoped** grant (global grants do not count). With the exam published as above and its topic ID from `GET /exams/<examId>/curriculum`:

```bash
psql "$DATABASE_URL" -c "INSERT INTO user_role (user_id, role_id, scope_type, scope_id)
  SELECT i.user_id, r.id, 'exam', '<examId>' FROM user_identity i, role r
  WHERE i.email = 'me@example.test' AND r.code = 'question_author'"
curl -X POST localhost:3000/api/v1/admin/questions -H "$H" -H "$J" -d '{"examId":"<examId>","stableCode":"PHY.0001",
  "content":{"stem":"Which particle has no charge?","options":[{"id":"a","text":"Proton"},{"id":"b","text":"Neutron"}]},
  "answerKey":{"correctOptionId":"b"},"topicNodeId":"<topicId>"}'
curl "localhost:3000/api/v1/admin/questions?examId=<examId>" -H "$H"
```

To edit, send `PATCH /admin/questions/<questionId>/draft` with the current `revision` and the full `content` and `answerKey`.

### Review and publish a question locally

A different user must review (the author cannot review their own version). Register and verify a second account, then grant it the reviewer and publisher roles for the exam:

```bash
psql "$DATABASE_URL" -c "INSERT INTO user_role (user_id, role_id, scope_type, scope_id)
  SELECT i.user_id, r.id, 'exam', '<examId>' FROM user_identity i, role r
  WHERE i.email = 'reviewer@example.test' AND r.code IN ('question_reviewer', 'question_publisher')"
# As the author: submit the current revision
curl -X POST localhost:3000/api/v1/admin/questions/<questionId>/submit -H "$H" -H "$J" -d '{"revision":1}'
# As the reviewer ($R holds the reviewer's bearer header): approve, then publish
curl -X POST localhost:3000/api/v1/admin/questions/<questionId>/reviews -H "$R" -H "$J" \
  -d '{"revision":1,"decision":"approved","reason":"Checked against NCERT"}'
curl -X POST localhost:3000/api/v1/admin/questions/<questionId>/publish -H "$R"
```

Published versions cannot be edited or deleted. `POST .../retire` takes a published question out of use.

### Generate a test locally

With a few published questions under subject `PHY`, create and publish a template as the exam administrator and publisher, then generate a test as any signed-in user:

```bash
curl -X POST localhost:3000/api/v1/admin/test-templates -H "$H" -H "$J" -d '{"examId":"<examId>","code":"PHY_DRILL",
  "title":"Physics drill","mode":"subject","durationSeconds":600,"marksCorrect":4,"marksIncorrect":1,
  "sections":[{"subjectCode":"PHY","questionCount":2}]}'
curl -X POST localhost:3000/api/v1/admin/test-templates/<templateId>/publish -H "$H"
curl -X POST localhost:3000/api/v1/tests -H "$H" -H "$J" -H "Idempotency-Key: first-try-001" -d '{"templateId":"<templateId>"}'
curl localhost:3000/api/v1/tests/<testId> -H "$H"
```

If there are not enough published questions, the API answers `409 insufficient-questions` and says how many each subject has.

Start the attempt and save an answer (send the same `Idempotency-Key` again if the request times out):

```bash
curl -X POST localhost:3000/api/v1/tests/<testId>/attempts -H "$H"
curl -X PUT localhost:3000/api/v1/attempts/<attemptId>/responses/<questionVersionId> -H "$H" -H "$J" \
  -H "Idempotency-Key: save-0001" -d '{"expectedRevision":0,"answer":{"selectedOptionId":"b"},"markedForReview":false}'
curl localhost:3000/api/v1/attempts/<attemptId> -H "$H"
```

The deadline is the start time plus the test's duration (placeholder rule: no pause, one attempt per test).

Submit to get the score, then review the answers:

```bash
curl -X POST localhost:3000/api/v1/attempts/<attemptId>/submit -H "$H"
curl localhost:3000/api/v1/attempts/<attemptId>/review -H "$H"
```

## 5. Web preview

```bash
cd apps/web
npm ci
npm run dev -- --port 3001
```

Open `http://localhost:3001`. Pages: `/`, `/practice`, `/preview`. The web app does not call the API yet.

## 6. Mobile preview

```bash
cd apps/mobile
npm ci
npm start
```

Offline practice needs SQLCipher, which Expo Go does not include, so use a development or native build on an Android/iOS device or emulator. To build an internal Android preview APK on Windows, run `.\scripts\build-preview-apk.ps1` from `apps/mobile`, or run the **Build Android preview APK** workflow in GitHub Actions.

## 7. Running the database integration tests

Use a disposable database whose name starts with `aspiriq_test_`. The tests refuse any other name.

```bash
createdb aspiriq_test_local
cd apps/api
DATABASE_URL=postgresql://<user>@localhost:5432/aspiriq_test_local npm run db:migrate
DATABASE_URL=postgresql://<user>@localhost:5432/aspiriq_test_local npm run test:db
```

## 8. Verify your setup

Run the checks in [`TESTING_GUIDE.md`](TESTING_GUIDE.md#quick-reference). On a clean clone at `e20bedb` all of them pass.

## Troubleshooting

| Symptom | Cause / fix |
|---|---|
| `/health/ready` returns 503 | `DATABASE_URL` unset or PostgreSQL not running; check `docker compose ps` |
| `POSTGRES_PASSWORD` error from Compose | `.env` missing; copy `.env.example` |
| Mobile "SQLCipher is unavailable in this app build" | Running in Expo Go; use a native build |
| DB tests refuse to run | Database name must start with `aspiriq_test_` |
| Windows Android build path errors | Use `build-preview-apk.ps1`, which builds from a short path |
