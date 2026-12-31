# AspirIQ Project Status Report

**Live document.** Report date: 2026-12-20. `main` includes the takeover docs (#42), the Expo patch updates (#43, #44), the Sprint 1 platform work (#45–#48: TD-1, TD-2, TD-3, TD-6, TD-7, OBS-1, OBS-3) and ID-1 registration for development (#50). Remaining Sprint 1 item: CI-3 (needs owner approval). ID-2 sign-in is done for development (#52, merged). ID-3 sessions (refresh, logout, session list) is done for development (#54, merged). CT-1 exam configuration and the public catalog are done for development (#55, merged). AZ-1 audit trail is done for development (#56, merged). CT-2 question drafts API is done for development (#57). Production auth needs E0-1 review and E0-4 values.

## Overall

| Item | Status |
|---|---|
| Stage | Foundation (Iteration 0) in progress; Iteration 1 building blocks under way |
| Health | **4.4 / 10**: healthy foundation, not yet a product ([assessment](docs/takeover/07-health-assessment.md)) |
| Release | None. Internal Android preview APK only |
| Deployment | None. Not authorised |
| Last product change | 2026-12-08 (PR #41); since then docs, dependency updates and refactoring only |
| Velocity | 41 merged PRs in 5 days (2026-12-04 to 2026-12-08) |

## Health scores

| Business | Functional | Technical | Architecture | Security | Documentation | Deployment | Testing | Maintainability | Scalability |
|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| 3 | 2 | 5 | 7 | 3 | 7 → 8* | 1 | 5 | 7 | 4 |

\* Documentation was scored 7 at the audit baseline. With the knowledge base added in #42 it is assessed at 8; operational runbooks are still missing.

## Build and test status (verified 2026-12-11)

| Part | Build / lint / typecheck | Tests |
|---|---|---|
| API | Pass | 44/44 unit (97.4% lines); 27/27 DB integration on disposable PostgreSQL |
| Web | Pass | 22/22 |
| Mobile | Pass (typecheck) | 30/30 |
| Pipeline tooling | — | Pass |
| Dependency audit | API, web: 0 vulnerabilities; mobile: moderate Expo-chain findings (known) | — |

## Iteration status

| Iteration | Status | Notes |
|---|---|---|
| 0 Foundation | In progress | Missing: auth endpoints, email delivery, DI wiring, environments, monitoring |
| 1 MVP Alpha | In progress | Identity endpoints ID-1 to ID-3, exam configuration CT-1, the audit trail AZ-1 and question drafts CT-2 done for development; no question publishing, tests or attempts yet |
| 2 MVP Beta | Preview only | Web synthetic player covers the UX |
| 3 v1.0 | Preview only | Explanations, retries and notes in the preview |
| 4–15 | Not started | |

Feature detail: [`docs/takeover/04-feature-inventory.md`](docs/takeover/04-feature-inventory.md) (42 features, none production-ready).

## Blockers

| Blocker | Owner | Backlog |
|---|---|---|
| Product, Security/Privacy and distinct Backup owners unassigned | Prabhi | E0-1 |
| Jurisdiction, residency, minors' consent and retention undecided | Privacy Owner | E0-2 |
| No licensed NEET content | Product Owner | E0-3 |
| Auth policy values and email provider unapproved | Security Owner | E0-4 |
| No hosting decision | Technical Owner | E0-5 |

## Top risks

R-1 launch blocked by governance; R-2 no licensed content; R-3 minors' data without a consent design; R-4 single maintainer and single runner machine; R-5 authentication abuse once endpoints open. Full register: [`RISK_REGISTER.md`](RISK_REGISTER.md).

## Recommended next sprint

**Sprint 1 (two weeks): "Wire the foundation and open registration safely."** Goal: a hardened API composition root and a designed, threat-reviewed registration endpoint.

| # | Item | Estimate |
|---|---|---|
| 1 | TD-1 ADR-0005 and folder layout decision: **done (#45)** | 1 d |
| 2 | TD-2 Nest modules + shared `Pool` provider: **done (#46)** | 1.5 d |
| 3 | TD-3 validated configuration: **done (#46)** | 1 d |
| 4 | TD-6, TD-7 dependency and image pinning: **done (#47)** | 0.5 d |
| 5 | CI-3 branch protection with required `CI result` | 0.25 d |
| 6 | OBS-1 structured request logging with correlation IDs; OBS-3 error codes: **done (#48)** | 1.5 d |
| 7 | ID-1 public registration and verification: **done for development (#50)**, production needs E0-1 review and E0-4 values; (endpoints, enumeration-safe responses, Redis rate limiting, dev email adapter, role seeding, contract tests) | 5 d |
| | **Total** | **~10.75 d** |

**After Sprint 1 (Iteration 1 so far):** ID-2 (#52), ID-3 (#54), CT-1 (#55), AZ-1 (#56), CT-2 (#57), CT-3 (#59, review and publish, merged) and TS-1 (#60, test generation, merged) and TS-2 (#61, attempts and saved answers, merged) and TS-3 (#62, submission, scoring and review) are done for development, with flagged placeholder rules. Next: TS-4 web integration.

In parallel (people): E0-1 owners, E0-4 auth policy values (needed before production auth), E0-5 hosting.

Definition of done: CI green; test map, backlog, changelog, status report and handover updated; security review requested for ID-1.

## Next report

Update this report at the end of each sprint or whenever a status above changes.
