# Architecture Decision Log

Index of architecture decisions. Full records live in [`docs/decisions/`](docs/decisions/README.md) as ascending four-digit ADRs. Add a row here in the same PR as any new ADR. All four recorded ADRs are still **Proposed**: the code follows them, but no owner has formally accepted them. Accepting them is part of backlog item E0-1.

## Recorded ADRs

| ADR | Title | Status | Date | Summary |
|---|---|---|---|---|
| [0001](docs/decisions/0001-modular-monolith.md) | Start with a modular monolith | Proposed | 2026-12-04 | One deployable API with strict feature boundaries; extract services only under measured need |
| [0002](docs/decisions/0002-data-driven-exam-capabilities.md) | Data-driven exams over registered capabilities | Proposed | 2026-12-04 | Exams are versioned configuration over registered question/scoring capabilities; new executable behaviour needs a release. Registry stub exists since CT-1 (#55) |
| [0003](docs/decisions/0003-immutable-content-and-attempt-snapshots.md) | Preserve immutable content and attempt snapshots | Proposed | 2026-12-04 | Published versions never change; attempts reference the versions they saw |
| [0004](docs/decisions/0004-source-of-truth-and-event-projections.md) | PostgreSQL authority and durable projections | Proposed | 2026-12-04 | PostgreSQL is authoritative; cache, search and analytics are rebuildable projections fed by an outbox |
| [0005](docs/decisions/0005-feature-folder-layout.md) | Feature folder layout for the API | Proposed | 2026-12-12 | Features under `src/features/<feature>/` with `feature.md`; identity and question-bank moved (TD-1) |
| [0006](docs/decisions/0006-opaque-access-tokens.md) | Opaque access tokens bound to sessions | Proposed | 2026-12-13 | Random bearer tokens, SHA-256 stored on `auth_session`, short-lived, revoked with the session; no JWT signing key (ID-2) |

## Decisions taken in code or docs without an ADR

The takeover audit found these. Each should get an ADR (backlog TD-5).

| Proposed ADR | Decision as implemented | Where |
|---|---|---|
| 0006 Password-based authentication | Email + password with provider-neutral email delivery; OTP/OAuth/social login out of scope for now | `docs/01` §1.6, REQ-001 |
| 0007 Password hashing parameters | scrypt N=32768, r=8, p=1, 16-byte salt, 64-byte key | `apps/api/src/features/identity/password.ts` |
| 0008 Opaque hashed tokens | Verification and refresh tokens are 32 random bytes stored as SHA-256 | `email-verification.ts`, `password-authentication.ts` |
| 0009 Web styling and state | Plain CSS and React state, not Tailwind/TanStack/Zustand as listed in `STACK.md` | `apps/web` |
| 0010 Mobile local encryption | SQLCipher via `expo-sqlite` with key in SecureStore | `apps/mobile/src/storage` |
| 0011 CI runner routing | Hosted-first routing to self-hosted runners via repository variables, optional run-order gate | `.github/workflows/route.yml`, `docs/pipeline/workflows.md` |
| 0012 Migration tool | `node-pg-migrate` with plain SQL, forward-only | `apps/api/migrations`, `STACK.md` |

## Decisions pending (blocked on owners)

Hosting provider and region; email provider; access-token format (opaque vs. signed); AI provider; search and queue technology; content licensing approach. See [`BACKLOG.md`](BACKLOG.md) epic E0.
