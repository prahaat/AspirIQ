# AspirIQ

AspirIQ is a competitive examination preparation platform planned to begin with NEET. The repository contains a Next.js web shell with a local synthetic practice preview, an initial NestJS API foundation, and an early Expo mobile preview with limited offline practice using synthetic examples. Registration, sign-in, sessions and exam/curriculum configuration exist in the API for local development only (behind `AUTH_ENABLED`). Production authentication, reviewed question content, server-managed tests, saved web attempts, real content collection, and production features are not implemented.

## Run locally

### Docker Compose development environment

With Docker Compose v2 installed, run the following from the repository root:

```powershell
Copy-Item .env.example .env
docker compose up --build -d
docker compose exec api npm run db:migrate
Invoke-RestMethod http://localhost:3000/api/v1/health/ready
```

PostgreSQL and Redis data persist in named local volumes. Ports are bound to loopback only. The sample credentials are for local development and must not be reused outside this stack. Redis is provisioned and passed to the API as `REDIS_URL`, but the API does not use Redis yet. `docker compose down` stops the services without deleting data; `docker compose down -v` deletes the local database and Redis volumes.

### Run the API on the host

With Node.js 24.16.0 and npm, run the following from the repository root:

```powershell
Set-Location apps\api
npm ci
npm run build
npm start
```

The process listens on port 3000 by default; `PORT` accepts an integer from 1 to 65535. All API settings are validated at startup; the keys and their rules are listed in [`SETUP_GUIDE.md`](SETUP_GUIDE.md). Liveness is available at `http://localhost:3000/api/v1/health/live`; PostgreSQL readiness is available at `http://localhost:3000/api/v1/health/ready`; generated OpenAPI is at `http://localhost:3000/api/docs`. Readiness requires `DATABASE_URL` and a responding PostgreSQL server; it does not check Redis or signify production readiness.

For the web preview, run `npm ci` and `npm run dev -- --port 3001` from `apps\web`, then open `http://localhost:3001`. `/practice` provides a short local sample with synthetic single-choice, multi-correct, assertion-reason, and numerical questions, a question palette, a local countdown, and tab-memory bookmarks. Multi-correct answers require an exact option match; numerical answers use exact numeric matching with no tolerance; assertion-reason uses single-choice scoring. These are preview rules, not exam scoring policies. Results are unofficial; dashboard totals and bookmarks clear on refresh, and no attempt data is persisted or sent to a server. Authentication, reviewed NEET content, API-backed tests, and saved student data are not implemented.

Each sample result also shows local subject and topic breakdowns; accuracy excludes skipped questions and is unavailable when none in a group are answered. The small synthetic samples do not measure mastery. Production account-backed analysis remains unimplemented.

After submission, sample answers and explanations are visible, and incorrect or skipped questions can be retried separately as fresh timed local samples. This is not account-backed revision or reviewed exam content.

Students can also write sample-question notes in result review and revisit them during in-app navigation. Notes remain only in memory and clear on refresh or closing the page; they are not saved to an account or sent to a server.

For the mobile preview, run `npm ci` and `npm start` from `apps\mobile`. Android and iOS development require the corresponding Expo-compatible tools and device or emulator. The app can run offline with two synthetic questions. They are pending review and excluded unless the user explicitly opts in; attempts are stored locally and results are unofficial. Offline practice requires a rebuilt native app with SQLCipher; Expo Go does not include SQLCipher. This preview is not exam-accurate or production-ready. Device recovery, backup behavior and security still require verification.

The Android preview APK workflow builds a bundled APK using Expo's generated debug signing key and retains the artifact for seven days. It does not need Metro to run, but is for internal testing only, not production or Play distribution. On Windows with Node.js 24, Java 17 and the Android SDK installed, run `.\scripts\build-preview-apk.ps1` from `apps\mobile`. It builds from an isolated short path to avoid native-tool path limits and writes `apps\mobile\build\aspiriq-preview.apk`.

To build a preview APK on demand, open GitHub **Actions**, select **Build Android preview APK**, choose **Run workflow**, and select the branch to build. After the run succeeds, download `aspiriq-android-preview-debug-signed` from that run's artifacts within seven days. The manual trigger becomes available once the workflow is on the default branch.

## Test

From `apps\api`, run `npm run format:check`, `npm run lint`, `npm run build`, then `npm test`. From the repository root, run `python -m unittest discover -s pipeline -p 'test_*.py'` for the documentation checker. The planned critical-journey acceptance-to-test map is [`docs/testing/test-map.md`](docs/testing/test-map.md).

From `apps\web`, run `npm run lint`, `npm run typecheck`, `npm test`, and `npm run build`. From `apps\mobile`, run `npm run format:check`, `npm run lint`, `npm run typecheck`, `npm test`, `npx expo install --check`, and `npx expo export --platform android`. Unit tests cover web sample scoring, timer calculations, and in-memory dashboard aggregation, plus mobile eligibility, scoring, synthetic content loading and attempt persistence using test SQLite databases; they do not verify production exam delivery, native encryption, device recovery, accessibility or full exam-taking acceptance.

Migrations `0001`–`0003` establish exam/catalog, identity/session/RBAC and draft-only single-choice question schemas. The internal question-draft repository validates and atomically stores content and answer keys, but no authoring or authentication APIs, authorization, publication workflow or database-role separation are implemented. Against an isolated disposable PostgreSQL database named `aspiriq_test_*`, set `DATABASE_URL` and, if needed, `PGUSER`/`PGASSWORD` in the environment, then run `npm run db:migrate` and `npm run test:db` from `apps\api`. Do not use a production database for tests. Never commit credentials.

The internal repository now checks active, exam-scoped author grants for draft writes. This is not end-to-end authorization: its actor must come from a future trusted authentication layer, and permissions are not provisioned automatically.

Migration `0004` adds the email-verification challenge and `0005` seeds the `student` role. `POST /api/v1/auth/register` and `POST /api/v1/auth/verify-email` work in local development behind `AUTH_ENABLED=true` with Redis rate limits and a file-based dev mailbox (see `SETUP_GUIDE.md`). `POST /api/v1/auth/login` and `GET /api/v1/auth/me` work the same way (opaque bearer tokens). So do refresh rotation, logout and `/api/v1/me/sessions`. Password reset and a real email provider are not implemented; production authentication remains disabled.

## Find your way

- **Start here (handover):** [`HANDOVER_DOCUMENT.md`](HANDOVER_DOCUMENT.md), then [`PROJECT_STATUS_REPORT.md`](PROJECT_STATUS_REPORT.md) and [`SESSION_HANDOVER_REPORT.md`](SESSION_HANDOVER_REPORT.md)
- Project overview: [`PROJECT_OVERVIEW.md`](PROJECT_OVERVIEW.md); plan: [`BACKLOG.md`](BACKLOG.md), [`ROADMAP.md`](ROADMAP.md)
- Guides: [`SETUP_GUIDE.md`](SETUP_GUIDE.md), [`TESTING_GUIDE.md`](TESTING_GUIDE.md), [`DEPLOYMENT_GUIDE.md`](DEPLOYMENT_GUIDE.md), [`SECURITY_GUIDE.md`](SECURITY_GUIDE.md), [`API_DOCUMENTATION.md`](API_DOCUMENTATION.md)
- Contributing: [`CONTRIBUTING.md`](CONTRIBUTING.md), [`CODING_STANDARDS.md`](CODING_STANDARDS.md)
- Records: [`CHANGELOG.md`](CHANGELOG.md), [`RELEASE_NOTES.md`](RELEASE_NOTES.md), [`ADR_DECISION_LOG.md`](ADR_DECISION_LOG.md), [`TECHNICAL_DEBT_REGISTER.md`](TECHNICAL_DEBT_REGISTER.md), [`RISK_REGISTER.md`](RISK_REGISTER.md)
- Architecture, system and database design (as built): [`ARCHITECTURE.md`](ARCHITECTURE.md), [`SYSTEM_DESIGN.md`](SYSTEM_DESIGN.md), [`DATABASE_DESIGN.md`](DATABASE_DESIGN.md)
- Takeover audit, reconstructed backlog and gap analysis: [`docs/takeover/`](docs/takeover/README.md)
- Product requirements: [`docs/01-product-and-requirements.md`](docs/01-product-and-requirements.md)
- System design and data model: [`docs/02-system-architecture-and-data.md`](docs/02-system-architecture-and-data.md)
- API, authentication, and authorization: [`docs/api/v1.md`](docs/api/v1.md)
- Wireframes and screen specifications: [`docs/04-experience-design.md`](docs/04-experience-design.md)
- Analytics, tutor, readiness, adaptive and quality designs: [`docs/05-learning-engine-design.md`](docs/05-learning-engine-design.md)
- Offline, delivery, security, testing and deployment designs: [`docs/06-offline-and-operations.md`](docs/06-offline-and-operations.md)
- Project context: [`docs/context.md`](docs/context.md)
- Feature index: [`docs/features.md`](docs/features.md)
- Privacy inventory: [`docs/privacy.md`](docs/privacy.md)
- CI/CD readiness: [`docs/pipeline/workflows.md`](docs/pipeline/workflows.md)
- Runner status: [`docs/pipeline/runners.md`](docs/pipeline/runners.md)

## Pipeline

CI and Doc workflows run on PRs and `main`. See the workflow registry for their scope and remaining gaps. Runner provisioning evidence and a distinct Backup Owner remain unverified; this foundation is not approved for production deployment.

