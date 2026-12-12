# Contributing to AspirIQ

This guide applies to every contributor, human or AI. Read [`HANDOVER_DOCUMENT.md`](HANDOVER_DOCUMENT.md) first, then follow the governance rules below.

## 1. Before you start a change

1. Pick an item from [`BACKLOG.md`](BACKLOG.md), or add one first. Name it in the PR.
2. Check its dependencies and any related debt in [`TECHNICAL_DEBT_REGISTER.md`](TECHNICAL_DEBT_REGISTER.md).
3. Read the relevant requirement (`docs/requirements/REQ-*.md`) and design sections, and check the existing implementation ([`SYSTEM_DESIGN.md`](SYSTEM_DESIGN.md)).
4. **Impact check.** State in the PR description the business, architecture, documentation, testing and deployment impact of the change, writing "none" where none applies.
5. Any hard-to-reverse decision needs an ADR in `docs/decisions/` and a row in [`ADR_DECISION_LOG.md`](ADR_DECISION_LOG.md).
6. Write acceptance criteria before implementing a story that has none (several Iteration 2–3 items still lack them).

## 2. Branches and commits

| Prefix | Use | Example |
|---|---|---|
| `feat/` | New capability | `feat/p1-pending-registration` |
| `fix/` | Bug fix | `fix/postgres-ci-context` |
| `docs/` | Documentation only | `docs/iteration-priorities` |
| `chore/` | Tooling, dependencies, CI | `chore/pin-web-devdeps` |

- One backlog item per PR, kept small. The history (41 PRs in five days) shows this works.
- Commit subjects use the imperative mood and sentence case, for example "Add atomic password session creation".
- Never commit to `main` directly. Never force-push a shared branch.

## 3. Pull request checklist

- [ ] Backlog item referenced; impact statement included
- [ ] Format, lint, typecheck, unit tests, and DB tests where relevant, all passing locally ([`TESTING_GUIDE.md`](TESTING_GUIDE.md))
- [ ] Tests added or updated, and [`docs/testing/test-map.md`](docs/testing/test-map.md) updated for any affected acceptance criterion
- [ ] **Document synchronisation** (section 4) done
- [ ] No secrets, real data, raw tokens or answer keys in code, logs, fixtures or docs
- [ ] Security review requested if a [trigger](SECURITY_GUIDE.md#4-security-review-triggers) applies
- [ ] `python pipeline/check_docs.py` passes

**CI result** must be green. Merging requires review; nobody merges their own security-sensitive PR without a second reviewer once one is assigned.

## 4. Mandatory document synchronisation

No change is complete until every affected document is updated in the same PR.

| Document | Update when |
|---|---|
| [`README.md`](README.md) | Run/test commands or user-visible capability change |
| [`BACKLOG.md`](BACKLOG.md) | Always: mark items done (`Done (#PR)`), add discovered items |
| [`ROADMAP.md`](ROADMAP.md) | An iteration's scope or status changes |
| [`CHANGELOG.md`](CHANGELOG.md) | Always: add a line under **Unreleased** |
| [`HANDOVER_DOCUMENT.md`](HANDOVER_DOCUMENT.md) | Next steps, risks or the "where to start" guidance change |
| [`PROJECT_STATUS_REPORT.md`](PROJECT_STATUS_REPORT.md) | Status of a feature, iteration, build or test changes |
| [`API_DOCUMENTATION.md`](API_DOCUMENTATION.md) + `docs/api/v1.md` | Any route, envelope or error change |
| [`ARCHITECTURE.md`](ARCHITECTURE.md), [`SYSTEM_DESIGN.md`](SYSTEM_DESIGN.md) | Module, flow or integration changes |
| [`DATABASE_DESIGN.md`](DATABASE_DESIGN.md) | Any migration |
| [`SETUP_GUIDE.md`](SETUP_GUIDE.md) | Prerequisites, env vars or setup steps change |
| [`DEPLOYMENT_GUIDE.md`](DEPLOYMENT_GUIDE.md) | Docker, Compose, workflows or environments change |
| [`TESTING_GUIDE.md`](TESTING_GUIDE.md) | Test commands, frameworks or layout change |
| [`TECHNICAL_DEBT_REGISTER.md`](TECHNICAL_DEBT_REGISTER.md) | Debt is added or paid |
| [`RISK_REGISTER.md`](RISK_REGISTER.md) | A risk appears, changes or closes |
| [`RELEASE_NOTES.md`](RELEASE_NOTES.md) | A version is released |
| `docs/context.md`, `docs/01-product-and-requirements.md` §1.6, `docs/requirements/REQ-*.md` | Requirement or iteration status changes (existing project rule) |

## 5. End of every working session

Overwrite [`SESSION_HANDOVER_REPORT.md`](SESSION_HANDOVER_REPORT.md) with the template's sections filled in. Another person or AI must be able to continue from it without chat history.

## 6. Quality gates

Every change is reviewed against architecture (consistent, reusable, extensible), code quality ([`CODING_STANDARDS.md`](CODING_STANDARDS.md)), security ([`SECURITY_GUIDE.md`](SECURITY_GUIDE.md)), performance (no needless work, efficient queries), testing (unit, integration, regression) and documentation (section 4).
