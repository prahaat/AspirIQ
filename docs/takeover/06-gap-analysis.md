# Phase 6 — Gap Analysis

Severity: **Critical** blocks the first real-user release · **High** must be closed in the current or next iteration · **Medium** should be scheduled · **Low** opportunistic. Backlog IDs refer to [05-backlog.md](05-backlog.md).

## Functional gaps

| # | Gap | Severity | Backlog |
|---|---|---|---|
| FG-1 | No client can reach any product capability; the API exposes only health endpoints | Critical | E2, E3, E4 |
| FG-2 | No sign-in, sign-out, password reset, session list/revoke | Critical | ID-1–ID-4 |
| FG-3 | No server-generated tests, attempts, scoring or results; the student loop is preview-only | Critical | TS-1–TS-4 |
| FG-4 | Questions can only be drafted (single-choice); no review, publish, other types, taxonomy mapping, imports or PYQs | Critical | CT-2–CT-7 |
| FG-5 | No admin UI for exams or questions (Iteration 1 scope) | High | CT-4 |
| FG-6 | No reviewed or licensed NEET content exists | Critical | E0-3 |
| FG-7 | Web and mobile have no API client, auth screens or navigation for accounts | High | TS-4, MB-1, MB-2 |
| FG-8 | Acceptance criteria missing for Iteration 2 topic analysis, Iteration 3 revision modes and notes, AI coaching, leaderboards/gamification, import schemas | High | IT2-3, IT3-1, IT3-2 |
| FG-9 | Persistent dashboard statistics, bookmarks and notes | High | IT2-2, IT3-2 |

## Technical gaps

| # | Gap | Severity | Backlog |
|---|---|---|---|
| TG-1 | Domain services are not Nest providers; each takes its own `Pool`. There is no composition root for product modules | High | TD-2 |
| TG-2 | Code structure diverges from the documented feature-folder architecture; no `feature.md` files | Medium | TD-1 |
| TG-3 | No configuration validation; direct `process.env` reads | Medium | TD-3 |
| TG-4 | No outbox/event infrastructure although ADR-0004 depends on it | Medium (before analytics) | E7 |
| TG-5 | Redis is provisioned but unused; rate limiting (which must fail closed) has no implementation | High | ID-1 |
| TG-6 | Large single UI components (web `PracticeDemo.tsx` 890 lines, mobile `StandalonePracticeApp.tsx` 905 lines) | Medium | MB-1 |
| TG-7 | Web stack in `STACK.md` (Tailwind, TanStack Query, Zustand) not adopted; decision not recorded | Low | TD-4, TD-5 |
| TG-8 | Error envelope has three generic codes; no field-level validation errors | Medium | OBS-3 |

## Security gaps

| # | Gap | Category | Severity | Backlog |
|---|---|---|---|---|
| SG-1 | No authentication layer: no access token, guard or trusted actor resolution | Authentication | Critical | ID-2 |
| SG-2 | No rate limiting or lockout on registration, verification or password checks | Authentication | Critical | ID-1 |
| SG-3 | scrypt with N=32768, r=8 uses ~32 MiB and significant CPU per hash on the default 4-thread libuv pool; unthrottled login/registration is a resource-exhaustion vector | Authentication / availability | High | ID-1, ID-2 |
| SG-4 | Refresh rotation, replay detection and revocation not implemented (schema ready) | Authentication | High | ID-3 |
| SG-5 | No roles or permissions seeded; no admin grant flow; no API-level authorization | Authorization | High | AZ-2 |
| SG-6 | No RLS and no separate runtime/migration DB roles | Authorization | High | AZ-3 |
| SG-7 | No audit trail for privileged actions | Compliance | High | AZ-1 |
| SG-8 | No security headers, CORS policy, request-size or timeout configuration in the API bootstrap | Transport | Medium | ID-2 |
| SG-9 | Production secret store, TLS and key rotation undefined | Secret management | High (before staging) | E0-5, OPS-1 |
| SG-10 | Redis and Node base images not digest-pinned; web dev dependency ranges not pinned | Supply chain | Low | TD-6, TD-7 |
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

---

## Technical-debt register

| ID | Debt | Impact | Remedy | Backlog |
|---|---|---|---|---|
| TD-1 | Folder structure vs. documented architecture | Inconsistent patterns as modules grow | ADR + move or amend docs | TD-1 |
| TD-2 | Services not in DI; multiple pools | Blocks controllers; connection sprawl | Database and feature modules | TD-2 |
| TD-3 | Unvalidated configuration | Late, unclear failures | Config schema | TD-3 |
| TD-4 | Stale stack/context docs | Misleads contributors and AI agents | Doc corrections | TD-4 |
| TD-5 | Monolithic UI components | Hard to extend to auth and navigation | Split into screens/components | MB-1 |
| TD-6 | Unpinned web dev dependencies and images | Non-reproducible builds | Exact pins and digests | TD-6, TD-7 |
| TD-7 | Preview scoring rules live in web and mobile clients only | Risk of divergence from server scoring | Port to server capability scorers; clients display only | TS-3 |

## Risk register

| ID | Risk | Likelihood | Impact | Mitigation | Owner |
|---|---|---|---|---|---|
| R-1 | Launch blocked by unassigned owners and undecided legal/consent obligations | High | High | E0-1, E0-2 now, in parallel with engineering | Prabhi |
| R-2 | No licensed NEET content at launch | High | High | E0-3 content sourcing plan | Product Owner (unassigned) |
| R-3 | Processing minors' data without guardian-consent design | Medium | High | Jurisdiction decision; consent flow before real users | Privacy Owner (unassigned) |
| R-4 | Single maintainer and single runner machine (bus factor 1) | High | High | Distinct backup owner; hosted-runner fallback already exists | Prabhi |
| R-5 | Authentication abuse (credential stuffing, scrypt exhaustion) when endpoints open | Medium | High | Rate limits, throttled hashing, monitoring before exposure | Security Owner (unassigned) |
| R-6 | Server scoring diverges from preview behaviour students have seen | Medium | Medium | Single scorer implementation; preview clearly labelled | Tech lead |
| R-7 | Scope creep from broad requirement labels into the first release | Medium | Medium | Keep Iterations 1–3 boundary (§1.6) | Product Owner |
| R-8 | Self-hosted runners execute external PR code | Low | High | Isolation of runner machines (accepted by user, documented) | Prabhi |
