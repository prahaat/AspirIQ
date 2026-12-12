# Phase 1 — Project Discovery and Audit

## Summary

AspirIQ is a NEET-first competitive-exam preparation platform from PKB Digital Solutions. The repository is a monorepo with three applications (`apps/api`, `apps/web`, `apps/mobile`), a GitHub Actions pipeline with self-hosted runner routing, and an unusually thorough design and requirements baseline under `docs/`.

The implementation is at the **end of a foundation stage**. Everything a student can use today is a local preview with synthetic questions: no account, no server-backed tests and no stored results. The API has carefully built internal building blocks (registration, email verification, password authentication, session creation, single-choice question drafts) but exposes only health endpoints. Production authentication is deliberately blocked in code.

Development was fast and disciplined: 41 small PRs in five days, each updating the requirement status, test map and context. The main risks are not code quality but missing decisions (owners, jurisdiction, consent, content licensing), missing integration (no HTTP endpoints wire the domain services together) and drift between the documented target folder structure and the code.

## Business layer

| Aspect | Finding | Source |
|---|---|---|
| Product vision | "Learn. Practice. Achieve." A multi-client exam-preparation platform where exams and curricula are data, not code branches. NEET first. | `docs/01-product-and-requirements.md` §1.1 |
| Business objectives | Reliable practice, measurable learning improvement, actionable weak-area insight, useful question content, offline resilience, new exams without releases (§1.2). Numerical targets, pricing, geography and concurrency are **not supplied**. | §1.2 |
| Target users | NEET aspirants (likely including minors), content administrators, super administrators, restricted support operators | §1.3, `docs/context.md` |
| Personas | Student; content administrator (author/reviewer/publisher, exam-scoped); super administrator; support/operator | §1.3 |
| Scope | First public release = Iterations 1–3 (MVP Alpha, Beta, v1.0). Iterations 4–9 later; 10–15 future. | §1.4, §1.6 |
| Key workflows | Register/sign in; configure and publish content; generate/take/submit/review a test; offline test and sync; review performance/readiness | `docs/context.md` critical journeys; UC-01…UC-06 |
| Value proposition | Configurable, exam-accurate mock practice with deterministic scoring, explainable analytics, offline mobile practice, and later AI tutoring and adaptive tests | §1.1, §1.4 |
| Unresolved business decisions | Product Owner, Security/Privacy Owner and distinct Backup Owner unassigned; launch jurisdiction, data residency, child/guardian consent, content licensing and retention unconfirmed; no reviewed NEET content source | `docs/context.md` |

## Functional layer

| Module | What exists | State |
|---|---|---|
| Identity (API) | Email-only pending registration; single-use email-verification challenges (hashed tokens); verification activates the account, stores the scrypt password hash and assigns `student`; password check with dummy-hash timing protection; atomic session creation with hashed refresh token | Internal services only; no endpoints, no email delivery, no refresh/revoke, no rate limits |
| Exam catalog (DB) | `exam`, `exam_version`, `exam_node` with published-version immutability triggers | Schema only; no service or API |
| Question bank (API) | Single-choice validation; draft repository with revision-checked edits and exam-scoped `question.author` permission check under grant locks | Internal; draft status only; no review/publish |
| Web practice preview | `/practice`: synthetic single-choice, multi-correct, assertion-reason and numerical questions; palette; review markers; countdown with auto-submit; bookmarks; subject/topic breakdown; answers and explanations; retry incorrect/skipped; notes. `/` dashboard with in-memory metrics. `/preview` status page | Preview, in-memory only |
| Mobile standalone practice | SQLCipher-encrypted SQLite (key in SecureStore), synthetic questions pending review and opt-in gating, local scoring, attempt persistence, reviewed-import commit safeguards | Preview; requires native build (not Expo Go) |
| Analytics, tutor, adaptive, offline sync, notifications, leaderboards, admin | Designed in docs | Not started |

Business rules found in code:

- Published exam versions and their nodes cannot be updated or deleted (DB triggers).
- Question drafts are `single-choice` and `draft` only (DB CHECK constraints).
- Draft writes require an active user holding `question.author` scoped to the question's exam; global-only grants are rejected.
- Passwords: 1–1,024 UTF-8 bytes; scrypt N=32768, r=8, p=1.
- Verification lifetime 1–86,400 s; session lifetime 1–2,592,000 s (safety bounds, not approved policy).
- Production start fails if `NODE_ENV=production` and `AUTH_ENABLED=true`.
- Mobile: unverified questions are excluded unless the user opts in; standalone results are unofficial.
- Web preview scoring: multi-correct exact match; numerical exact match with no tolerance; assertion-reason scored as single choice.

## Technical layer

| Area | Finding |
|---|---|
| Languages | TypeScript throughout; Python for pipeline tooling; SQL migrations |
| API | NestJS 12.6.3 on Express, `pg` 8.23.1, `node-pg-migrate` 9.0.1, `@nestjs/swagger` for generated OpenAPI. Global prefix `/api/v1`; global exception filter returns `{error:{code,message,correlationId}}` |
| Web | Next.js 16.5.1 App Router, React 19.3.1, plain CSS (`globals.css`). Tailwind, TanStack Query and Zustand from `STACK.md` are **not** used |
| Mobile | Expo 58.1.1, React Native 0.88.1, `expo-sqlite` with SQLCipher, `expo-secure-store`. No navigation library; single 905-line screen component |
| Patterns | Repository classes taking a `pg.Pool`; explicit `withTransaction` helper; row locks (`FOR UPDATE`/`FOR SHARE`) for consistency; pure validation functions; dependency-injected storage openers on mobile for testability |
| Architectural style | Modular monolith (ADR-0001); data-driven exam capabilities (ADR-0002); immutable content and attempt snapshots (ADR-0003); PostgreSQL source of truth with event projections (ADR-0004) |
| Integration | Domain services are plain classes **not registered** in the Nest module; only `HealthController` and `DatabaseReadinessService` are wired |
| External integrations | None implemented. Email, OTP, push, AI, object storage, search and Redis use are planned |

## Infrastructure layer

| Area | Finding |
|---|---|
| Hosting | Not selected. Design targets containers behind CDN/WAF/TLS, managed PostgreSQL with PITR, Redis, private S3, OpenSearch; Kubernetes optional |
| Local environment | `compose.yaml`: PostgreSQL 17 (digest-pinned), Redis 7 (tag only), API container; loopback-only ports; `.env.example` with local-only credentials |
| Containers | `apps/api/Dockerfile` multi-stage, non-root `node` user; base image tag not digest-pinned (fixed in #47: `node:24.16.0-alpine@sha256:…`). No web or mobile container |
| CI | `ci.yml`: route → optional gate → API, mobile, web, database, policy (doc checker), security (Gitleaks) jobs or a bundled self-hosted job → `CI result`. Actions pinned by SHA |
| Other workflows | `doc.yml` (relative link check), `build-apk.yml` (debug-signed preview APK, 7-day artifact), reusable `route.yml` and `gate.yml` |
| Runners | Two self-hosted runners on one PC (Windows and WSL) plus GitHub-hosted first. Gate and deploy labels unmatched; provisioning evidence missing |
| Deployment | None. No staging or production environment, no deploy workflow |
| Monitoring | Liveness and readiness endpoints; correlation ID on errors. No metrics, tracing, alerting or log shipping |

## Testing layer

| Type | Present | Notes |
|---|---|---|
| API unit | 44 tests (`apps/api/test`) | 80% executed-line coverage gate on compiled `dist`; not changed-line coverage |
| API database integration | 27 tests (`apps/api/test-db`) | Disposable `aspiriq_test_*` database guard; covers rollback, concurrency and grant scoping |
| Web unit | 22 tests | Scoring model, timer, notes, summary |
| Mobile unit | 30 tests | Eligibility, scoring, bootstrap, synthetic questions, import commit, using in-memory SQLite |
| Pipeline tooling | Python unittest for doc checker, routing and run-order gate | |
| API contract tests | None | `docs/api/v1.md` contract is not tested against runtime |
| E2E (web/mobile) | None | No Playwright, Detox or Maestro |
| Accessibility | None automated | WCAG 2.2 AA is a stated target |
| Performance/load | None | |
| Security (SAST/licence) | Gitleaks only; `npm audit` high gate | SAST, licence scan and DAST unconfigured |
