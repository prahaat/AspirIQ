# Phase 6 — Gap Analysis

Severity: **Critical** blocks the first real-user release · **High** must be closed in the current or next iteration · **Medium** should be scheduled · **Low** opportunistic. Backlog IDs refer to [`BACKLOG.md`](../../BACKLOG.md).

## Functional gaps

| # | Gap | Severity | Backlog |
|---|---|---|---|
| FG-1 | No client can reach any product capability; the API exposes only health endpoints | Critical | E2, E3, E4 |
| FG-2 | No sign-in, sign-out, password reset, session list/revoke | Critical | ID-1–ID-4 |
| FG-3 | The server test loop exists for development (generation TS-1 #60, attempts TS-2 #61, scoring and review TS-3 #62) but no client uses it; the student loop in the apps is preview-only | Critical | TS-4–TS-5 |
| FG-10 | Exam and curriculum configuration had no API | High | CT-1 (implemented for development #55) |
| FG-4 | Single-choice questions only; no other types, imports or PYQs. Draft API and topic mapping (CT-2, #57) and review/publication (CT-3, #59) done for development; no admin screens | Critical | CT-4–CT-7 |
| FG-5 | No admin UI for exams or questions (Iteration 1 scope) | High | CT-4 |
| FG-6 | No reviewed or licensed NEET content exists | Critical | E0-3 |
| FG-7 | Web and mobile have no API client, auth screens or navigation for accounts | High | TS-4, MB-1, MB-2 |
| FG-8 | Acceptance criteria missing for Iteration 2 topic analysis, Iteration 3 revision modes and notes, AI coaching, leaderboards/gamification, import schemas | High | IT2-3, IT3-1, IT3-2 |
| FG-9 | Persistent dashboard statistics, bookmarks and notes | High | IT2-2, IT3-2 |

## Technical gaps

| # | Gap | Severity | Backlog |
|---|---|---|---|
| TG-1 | Domain services are not Nest providers; each takes its own `Pool`. There is no composition root for product modules | High | TD-2 (closed #46) |
| TG-2 | Code structure diverges from the documented feature-folder architecture; no `feature.md` files | Medium | TD-1 |
| TG-3 | No configuration validation; direct `process.env` reads | Medium | TD-3 (closed #46) |
| TG-4 | No outbox/event infrastructure although ADR-0004 depends on it | Medium (before analytics) | E7 |
| TG-5 | Redis is provisioned but unused; rate limiting (which must fail closed) has no implementation | High | ID-1 (#50), ID-2 (#52): Redis limits on registration, verification and login |
| TG-6 | Large single UI components (web `PracticeDemo.tsx` 890 lines, mobile `StandalonePracticeApp.tsx` 905 lines) | Medium | MB-1 |
| TG-7 | Web stack in `STACK.md` (Tailwind, TanStack Query, Zustand) not adopted; decision not recorded | Low | TD-4, TD-5 |
| TG-8 | Error envelope has three generic codes; no field-level validation errors | Medium | OBS-3 (closed #48) |

## Security gaps

| # | Gap | Category | Severity | Backlog |
|---|---|---|---|---|
| SG-1 | No authentication layer: no access token, guard or trusted actor resolution | Authentication | Critical | ID-2 (development sign-in, guard and actor resolution added #52) |
| SG-2 | No rate limiting or lockout on registration, verification or password checks | Authentication | Critical | ID-1 (#50), ID-2 (#52): all three limited |
| SG-3 | scrypt with N=32768, r=8 uses ~32 MiB and significant CPU per hash on the default 4-thread libuv pool; unthrottled login/registration is a resource-exhaustion vector | Authentication / availability | High | ID-1, ID-2 (rate limits plus a hashing concurrency cap #52) |
| SG-4 | Refresh rotation, replay detection and revocation not implemented (schema ready) | Authentication | High | ID-3 (implemented for development #54) |
| SG-5 | No roles or permissions seeded; no admin grant flow; no API-level authorization | Authorization | High | AZ-2 |
| SG-6 | No RLS and no separate runtime/migration DB roles | Authorization | High | AZ-3 |
| SG-7 | No audit trail for privileged actions | Compliance | High | AZ-1 (implemented for development #56; read API and retention still open) |
| SG-8 | No security headers, CORS policy, request-size or timeout configuration in the API bootstrap | Transport | Medium | ID-2 |
| SG-9 | Production secret store, TLS and key rotation undefined | Secret management | High (before staging) | E0-5, OPS-1 |
| SG-10 | Redis and Node base images not digest-pinned; web dev dependency ranges not pinned | Supply chain | Low | TD-6, TD-7 (closed #47) |
| SG-11 | No SAST, licence scan, SBOM or DAST; only Gitleaks and `npm audit` (high) | Supply chain | Medium | CI-1 |
| SG-12 | Jurisdiction, child/guardian consent, retention, deletion/export duties undecided; likely minors among users | Compliance | Critical | E0-2 |
| SG-13 | Registration pre-hijacking threat review still open; earlier verification challenges stay valid after reissue | Authentication | Medium | ID-1 |
| SG-14 | Mobile: SQLCipher encryption, backup exclusion and key-loss recovery not verified on devices | Data protection | Medium | MB-3 |

Strengths worth keeping: tokens stored only as hashes; credentials chosen by the verified token holder; dummy-hash timing protection; row locks around grant checks and session creation; production-auth kill switch; Gitleaks on full history; SHA-pinned Actions.

## Testing gaps

| # | Gap | Severity |
|---|---|---|
| TS-G1 | No API contract tests against `docs/api/v1.md` | High |
| TS-G2 | No end-to-end tests (web Playwright, mobile Detox/Maestro) for any critical journey | High |
| TS-G3 | No accessibility automation although WCAG 2.2 AA is a target | Medium |
| TS-G4 | No performance or load testing; no capacity forecast to test against | Medium |
| TS-G5 | Coverage gate measures executed lines over loaded `dist` files, not changed source lines; files never imported by tests are invisible to it | Medium |
| TS-G6 | No device tests for mobile encryption, restart, or recovery | Medium |
| TS-G7 | No UAT plan or test-case catalogue | Medium |
| TS-G8 | No security tests for rate limiting, enumeration timing or cross-user access (blocked on endpoints) | High |

Current automated coverage is good for what exists: 96 unit tests and 27 database integration tests, all passing.

## Performance gaps

| # | Gap | Severity |
|---|---|---|
| PG-1 | No capacity forecast, so REQ-009 SLOs cannot be validated | Medium |
| PG-2 | Password hashing concurrency limits not designed (see SG-3); may need a dedicated worker pool or queue | High |
| PG-3 | Readiness probe uses its own one-connection pool; future modules need a shared, sized pool | Low |
| PG-4 | Synchronized exam start/submit spikes (2× forecast) untested; caching of published catalog not implemented | Medium (before launch) |
| PG-5 | No indexes yet for attempt/result queries (tables do not exist) — design them with the queries | Low |

## Documentation gaps

See the [documentation inventory](02-documentation-inventory.md). Highest priority: deployment guide and runbooks, risk register (seeded below), consent/retention policy, content licensing policy, ADRs for decisions already taken in code, and corrections to `STACK.md`, `docs/context.md` and `docs/features.md`.

## Registers

The technical-debt and risk registers found during this analysis are maintained as live documents: [`TECHNICAL_DEBT_REGISTER.md`](../../TECHNICAL_DEBT_REGISTER.md) and [`RISK_REGISTER.md`](../../RISK_REGISTER.md).
