# AspirIQ Architecture

**Status:** Reconstructed from source code at `e20bedb` on 2026-12-11 (takeover audit, Phase 3). Each section shows what is **built** and what is **designed** but not yet built. The target design remains in [`docs/02-system-architecture-and-data.md`](docs/02-system-architecture-and-data.md) and the ADRs in [`docs/decisions/`](docs/decisions/README.md); this document does not replace them.

## 1. System context

```mermaid
flowchart LR
  Student([Student])
  Admin([Content / super admin])
  Ops([Operator])
  subgraph AspirIQ
    Web[Web app]
    Mobile[Mobile app]
    API[API + workers]
  end
  Email[[Email provider]]
  AI[[AI provider]]
  Push[[Push provider]]
  Drive[[Google Drive / OneDrive]]
  Student --> Web
  Student --> Mobile
  Admin --> Web
  Ops --> API
  Web --> API
  Mobile --> API
  Mobile -.optional encrypted backup.-> Drive
  API -.-> Email
  API -.-> AI
  API -.-> Push
```

| Actor / system | Built today | Designed |
|---|---|---|
| Student | Uses web and mobile previews with synthetic local data only | Accounts, server tests, analytics, offline packs |
| Content / super admin | None | Admin web for exams, questions, review, publication, roles |
| Operator | Health endpoints only | Monitoring, audit search, runbooks |
| Email, AI, push, cloud-drive providers | None selected or integrated | Provider-neutral adapters |

The web and mobile apps **do not call the API today**. They are independent local previews.

## 2. High-level architecture

**Style:** modular monolith (ADR-0001) with separately deployable web, mobile and API clients; PostgreSQL is the source of truth, and caches, search and analytics are rebuildable projections (ADR-0004).

```mermaid
flowchart TB
  subgraph Clients
    W["apps/web — Next.js 16 (built: local preview)"]
    M["apps/mobile — Expo 58 (built: standalone preview)"]
  end
  subgraph Server
    A["apps/api — NestJS 12 (built: health + internal services)"]
    Wk["Workers / outbox relay (designed)"]
  end
  subgraph Data
    PG[("PostgreSQL 17 (built: 4 migrations)")]
    R[("Redis (provisioned, unused)")]
    S3[("Object storage (designed)")]
    OS[("OpenSearch (designed)")]
  end
  M --- L[("SQLCipher SQLite on device (built)")]
  W -. designed .-> A
  M -. designed .-> A
  A --> PG
  A -. designed .-> R
  A -. designed .-> S3
  Wk -. designed .-> OS
  PG -. designed outbox .-> Wk
```

## 3. Component architecture

| Component | Path | Built | Key files |
|---|---|---|---|
| API process | `apps/api` | Nest bootstrap, `/api/v1` prefix, global error filter, Swagger at `/api/docs`, production-auth guard | `src/main.ts`, `src/platform/*` |
| Identity services | `apps/api/src/features/identity` | Registration, email verification, password hashing/authentication, session creation (Nest providers in `IdentityModule`, built from the shared pool) | `registration.ts`, `email-verification.ts`, `password.ts`, `password-authentication.ts` |
| Audit writer | `apps/api/src/platform` | `recordAudit` on the caller's transaction, redaction, correlation ID from the request context (AZ-1) | `audit.ts`, `request-context.ts` |
| Exam catalog | `apps/api/src/features/exam-catalog` | Public `GET /exams*`; `/admin/exams` configuration and publish behind the bearer guard; capability registry stub (CT-1) | `exam-catalog.ts`, `exams.controller.ts`, `admin-exams.controller.ts`, `capabilities.ts` |
| Question services | `apps/api/src/features/question-bank` | Single-choice validation, draft repository with topic mapping, `/admin/questions` controller behind the bearer guard (CT-2), review and publication workflow with separation of duties (CT-3), exam-scoped permission checks | `single-choice.ts`, `question-drafts.ts`, `question-workflow.ts`, `admin-questions.controller.ts`, `question-author-access.ts` |
| Test delivery | `apps/api/src/features/test-delivery` | Test templates (`/admin/test-templates`), published template list, test generation and snapshot read for students (TS-1), attempts and saved answers with server deadlines (TS-2), submission, scoring and review (TS-3) | `scoring.ts`, `results.ts`, `attempts.ts`, `attempts.controller.ts`, `test-templates.ts`, `test-generation.ts`, `template-input.ts`, `admin-test-templates.controller.ts`, `tests.controller.ts` |
| Migrations | `apps/api/migrations` | Exam catalog, identity/RBAC, question drafts, email verification, access tokens, exam roles, audit events, question topics, question review/publication, test templates and snapshots, attempts, results | `0001`–`0013` |
| Web app | `apps/web/src/app` | Home dashboard, `/practice` synthetic player, `/preview` status page | `practice/PracticeDemo.tsx`, `practice/practice-model.ts` |
| Mobile app | `apps/mobile/src` | Encrypted storage bootstrap, eligibility, scoring, attempt persistence, import commit, single practice screen | `practice/StandalonePracticeApp.tsx`, `storage/*`, `importing/commit.ts` |
| Pipeline | `.github`, `scripts`, `pipeline` | CI, Doc, APK build, routing, run-order gate, doc-link checker | `workflows/*.yml`, `scripts/resolve-runner.py` |

**Integration gap:** since TD-2 the identity and question services are Nest providers resolved from one shared pool, and since ID-1 the identity feature has `AuthController` (`/auth/register`, `/auth/verify-email`) behind `AUTH_ENABLED`, plus `/auth/login` and `/auth/me` with a bearer-token guard (ID-2), and `/auth/refresh`, `/auth/logout` and `/me/sessions` (ID-3). The exam catalog has public and admin controllers (CT-1), and question drafts have an admin controller (CT-2).

## 4. Module architecture

### 4.1 API

```mermaid
flowchart LR
  main[main.ts] --> Config[loadConfig]
  main --> AppModule
  AppModule --> Platform[PlatformModule: APP_CONFIG, Database]
  AppModule --> Health[HealthController]
  Health --> Ready[DatabaseReadinessService]
  Ready --> Platform
  AppModule --> IdM[IdentityModule]
  AppModule --> QbM[QuestionBankModule]
  IdM --> Platform
  QbM --> Platform
  subgraph "Providers without controllers"
    Reg[Registration] --> EV[issueEmailVerification]
    EVS[EmailVerification] --> PW[password.ts]
    PA[PasswordAuthentication] --> PW
    QD[QuestionDraftRepository] --> SC[single-choice.ts]
    QD --> QA[requireQuestionAuthorAccess]
    Reg --> Tx[platform/transaction.ts]
    EVS --> Tx
    PA --> Tx
    QD --> Tx
  end
```

Module rules observed in code: business validation is pure and framework-free (`single-choice.ts`, `identity-input.ts`); persistence classes own SQL and transactions; there are no cross-module imports between `identity` and `questions` except shared `platform/transaction`.

**Layout:** features live under `src/features/<feature>/` with a `feature.md` each ([ADR 0005](docs/decisions/0005-feature-folder-layout.md)); `src/platform/` holds startup and shared mechanisms. Files inside a feature move to the `contract/flow/rules/data/public` naming incrementally, as each feature gains its HTTP contract.

### 4.2 Web

Single App Router tree: `layout.tsx`, `page.tsx` (dashboard with `WorkspaceMetrics`), `practice/` (player UI in one 890-line component plus pure `practice-model.ts` and `practice-timer.ts`), `preview/`. State is React state in a client component; no data layer, no API client, no auth routes, no admin routes. Styling is a single `globals.css`.

### 4.3 Mobile

`App.tsx` renders `StandalonePracticeApp` (one 905-line screen). Supporting modules are well separated and tested: `storage/bootstrap.ts` (key handling and database-file consistency), `storage/standalone.ts` (Expo bindings), `storage/syntheticQuestions.ts`, `practice/eligibility.ts`, `practice/scoring.ts`, `practice/localPractice.ts`, `importing/commit.ts`. No navigation library, no API client.

## 5. API architecture

| Aspect | Built | Designed ([`docs/api/v1.md`](docs/api/v1.md)) |
|---|---|---|
| Base path | `/api/v1` | Same |
| Endpoints | `GET /health/live`, `GET /health/ready` | ~45 endpoints across auth, profile, catalog, tests, attempts, analytics, tutor, bookmarks, offline sync, admin |
| Error envelope | `{error:{code,message,details?,correlationId}}`; status codes per `docs/api/v1.md` §15.5 plus `ApiError` for specific codes; `X-Request-Id` correlation; JSON request logs | Field-level validation from DTOs; metrics (OBS-2) |
| Documentation | Generated OpenAPI at `/api/docs/openapi.json` | `docs/api/v1.md` is the contract source of truth |
| Versioning | URL prefix | Additive changes or new version |
| Idempotency, pagination, rate limiting | None | Idempotency keys, cursor pagination, rate limits |
| Contract tests | None | Required for each acceptance criterion |

## 6. Security architecture

| Control | Built | Gap / designed |
|---|---|---|
| Password storage | scrypt (N=32768, r=8, p=1, 16-byte salt, 64-byte key), timing-safe compare, dummy hash for unknown users | Password policy, breach check, MFA for privileged users |
| Tokens | Verification and refresh tokens: 32 random bytes, only SHA-256 hashes stored | Access tokens, refresh rotation, replay detection, revocation |
| Account activation | Credentials chosen only by verification-token holder; activation atomic | Email delivery, enumeration-resistant responses, rate limits |
| Authorization | RBAC tables (`role`, `permission`, `role_permission`, `user_role` with scope); `question.author` exam-scoped check with row locks | Request authentication, guards, RLS, non-owner DB role, seeded roles/permissions |
| Production safety | Startup fails if `NODE_ENV=production` and `AUTH_ENABLED=true` | Approved provider, jurisdiction and policy |
| Audit | None | Append-only audit events for privileged actions |
| Secrets | `.env.example` with local-only values; Gitleaks in CI | Managed secret store |
| Transport | Loopback-only ports locally | TLS, WAF, CORS, security headers |
| Supply chain | Lockfiles; Actions pinned by SHA; `npm audit` high gate; Postgres image digest-pinned | Node and Redis images not digest-pinned; SAST, licence scan, SBOM |
| Mobile | SQLCipher database, key in SecureStore (`WHEN_UNLOCKED_THIS_DEVICE_ONLY`) | Backup exclusion, device recovery, key loss handling |

Threat cases and target controls: [`docs/02` §7.5](docs/02-system-architecture-and-data.md#75-threat-cases-and-controls) and [`docs/06` §27](docs/06-offline-and-operations.md#27-security-architecture).

## 7. Database architecture

PostgreSQL 17 (CI) is the system of record; migrations are forward-only SQL via `node-pg-migrate`. Six migrations create 15 tables, seed the `student` role and add session access tokens across the exam catalog, identity/RBAC, question drafts and email verification. Published exam content is protected by triggers. No attempts, results, audit, outbox or analytics tables exist yet. Full detail: [`DATABASE_DESIGN.md`](DATABASE_DESIGN.md).

Mobile keeps a separate SQLCipher-encrypted SQLite database (`standalone-practice.db`) for standalone practice.

## 8. Deployment architecture

| Environment | Built | Designed |
|---|---|---|
| Local | Docker Compose: Postgres 17, Redis 7, API; loopback-only; named volumes | — |
| CI | GitHub Actions with hosted-first routing to self-hosted Windows/WSL runners; disposable Postgres for DB tests | — |
| Mobile distribution | Debug-signed preview APK artifact (7 days) | Play/App Store release signing, AAB/IPA workflows |
| Staging | None | Separate account/network; identical digest; synthetic journeys |
| Production | None (deploy explicitly not authorised) | CDN/WAF/TLS ingress, stateless API replicas, workers, managed Postgres with PITR, Redis, private S3, OpenSearch, observability; manual approval-gated promotion |

Target topology diagram: [`docs/06` §29](docs/06-offline-and-operations.md#29-production-deployment-architecture).
