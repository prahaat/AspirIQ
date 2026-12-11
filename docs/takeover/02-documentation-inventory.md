# Phase 2 — Documentation Inventory and Assessment

## Assessment summary

The project has a strong requirements and design baseline (PRD/SRS, ten requirement files with acceptance criteria, four ADRs, API contract, privacy inventory, test map, pipeline registry). Status statements in `README.md`, `docs/context.md`, the §1.6 backlog and the test map were updated with almost every PR and are accurate as of `e20bedb`.

Weaknesses are concentrated in three places:

1. **Structure drift.** Several design documents describe a target folder layout and stack (feature folders with `feature.md`, Tailwind/TanStack/Zustand, Expo Router) that the code does not follow. Readers cannot tell target from current state.
2. **Stale component rows.** `STACK.md` and `docs/context.md` still describe the web and mobile apps as unselected or shell-only.
3. **Operational documents are missing.** No runbooks, deployment guide, release notes/changelog, risk register, technical-debt register, user manual, UAT plan or architecture overview at the repository root.

## Inventory

Status values: **AVAILABLE** (present and usable), **OUTDATED** (exists, needs updates), **INCOMPLETE** (partial), **MISSING**.

### Existing documents

| Document | Type | Status | Notes / required action |
|---|---|---|---|
| `README.md` | Setup guide, overview | AVAILABLE | Accurate run/test instructions. Long prose paragraphs; would benefit from a status table. Linked to takeover docs by this audit |
| `STACK.md` | Technology stack | OUTDATED → corrected in #42 | Web row says "Not selected/verified" but Next.js 16.5.1 / React 19.3.1 are in use; lists Tailwind, TanStack Query and Zustand, none of which are installed. Web dev dependencies use caret ranges, contrary to the pinning rule |
| `docs/context.md` | Handover / project context | OUTDATED (minor) → corrected in #42 | Mobile row says "Early preview shell only; exam, storage … not implemented", but encrypted storage, eligibility, scoring and attempt persistence exist. Otherwise the best single handover document |
| `docs/01-product-and-requirements.md` | PRD + SRS + use cases + user stories + backlog | AVAILABLE (REQ-001 summary and US-01 corrected in #42) | §2.3 summarises REQ-001 as "Verified OTP/OAuth" and US-01 mentions mobile/identity-provider sign-in, but the selected model is email + password (social login out of scope). Business targets, pricing, geography and concurrency are explicitly TBD |
| `docs/requirements/REQ-001…REQ-010` | Requirements with acceptance criteria | AVAILABLE / INCOMPLETE | Good AC quality. Acceptance criteria still to be written for: Iteration 2 subject/topic breakdown, Iteration 3 wrong-question/revision modes and notes, AI post-test coaching, leaderboards/gamification, import schemas and limits |
| `docs/02-system-architecture-and-data.md` | Architecture, HLD, LLD, ER, schema, folder structure | OUTDATED | Target design, not as-built. §10–11 describe tables (attempts, results, audit, outbox, etc.) that do not exist; §12–14 folder structures are not followed by the code. Needs "current vs. target" labelling — see [`ARCHITECTURE.md`](../../ARCHITECTURE.md) and [`DATABASE_DESIGN.md`](../../DATABASE_DESIGN.md) |
| `docs/03-api-auth-and-authorization.md` | Pointer | AVAILABLE | Four-line pointer to `docs/api/v1.md`; could be removed |
| `docs/api/v1.md` | API specification | AVAILABLE | Clear about what is implemented (health only) vs. planned. No machine-readable OpenAPI checked in; runtime OpenAPI covers health only |
| `docs/api/events.md` | Event contracts | INCOMPLETE | Event names only; no schemas, owners or consumers (stated as proposals) |
| `docs/04-experience-design.md` | UI/UX wireframes and screen specs | AVAILABLE | Text wireframes; no visual designs, design tokens or component library documentation |
| `docs/05-learning-engine-design.md` | Analytics, tutor, readiness, adaptive, quality design | AVAILABLE | Design only; nothing implemented |
| `docs/06-offline-and-operations.md` | Offline, CI/CD, security, test strategy, deployment | AVAILABLE / INCOMPLETE | Strategy level. No concrete hosting choice, environments, runbooks or restore procedure |
| `docs/decisions/0001–0004`, `README.md` | ADRs | AVAILABLE | Four foundational ADRs. Missing ADRs for decisions already taken in code: password auth over OTP/OAuth, scrypt parameters, plain-CSS web (no Tailwind), SQLCipher for mobile, self-hosted runner routing |
| `docs/features.md` | Feature index | OUTDATED → as-built note added in #42 | Planned folders `apps/api/src/features/*` do not exist; code lives in `src/identity`, `src/questions`, `src/platform`. No `feature.md` files exist despite the stated rule |
| `docs/privacy.md` | Privacy / sensitive-data inventory | INCOMPLETE | Good inventory; all retention, jurisdiction and owner fields pending. Standalone mobile storage is not listed as its own row |
| `docs/testing/test-map.md` | Test plan / traceability | AVAILABLE | Accurate AC-to-test map. No test plan for E2E, accessibility, performance or UAT |
| `docs/pipeline/workflows.md` | CI/CD registry | AVAILABLE | Detailed; settings snapshot dated 2026-12-04 |
| `docs/pipeline/runners.md` | Runner evidence | INCOMPLETE | Provisioning, smoke-run and recovery evidence explicitly missing |
| `docs/standards/engineering-standard-adoption.md` | Standards adoption | OUTDATED → corrected in #42; still INCOMPLETE | Still says "the repository has no verified runtime commands or code". Control-by-control evidence not yet recorded |
| `apps/web/README.md` | App readme | AVAILABLE | Accurate description of preview behaviour and rules; no run/test commands (those are in the root README) |
| `apps/web/AGENTS.md` | Agent notes | AVAILABLE | Generated by `next dev`; tooling guidance only |
| `artefacts/Master Prompt.txt` | Original AI build prompt | AVAILABLE | Historical input to the previous AI; not referenced from docs |
| `artefacts/Logo.txt`, `artefacts/AppLogo/*`, `artefacts/OrgLogo/*` | Brand assets | AVAILABLE | No brand/visual guideline document |

### Expected documents not present

| Document | Status | Priority | Notes |
|---|---|---|---|
| BRD (business requirements) | MISSING | Medium | Business case, pricing, market, success targets. Partly covered by PRD §1.2, but numbers are absent |
| Root architecture overview | MISSING → created | High | Created as [`ARCHITECTURE.md`](../../ARCHITECTURE.md) |
| Project overview | MISSING → created | High | Created as [`PROJECT_OVERVIEW.md`](../../PROJECT_OVERVIEW.md) |
| System design (as-built) | MISSING → created | High | Created as [`SYSTEM_DESIGN.md`](../../SYSTEM_DESIGN.md) |
| Database design (as-built) | MISSING → created | High | Created as [`DATABASE_DESIGN.md`](../../DATABASE_DESIGN.md) |
| Deployment guide | MISSING → created | High (before staging) | [`DEPLOYMENT_GUIDE.md`](../../DEPLOYMENT_GUIDE.md): current artifacts, blockers and target process; concrete steps blocked on hosting choice |
| Operations runbooks (incident, backup/restore, key rotation) | MISSING | High (before launch) | |
| Release notes / CHANGELOG | MISSING → created | Medium | [`CHANGELOG.md`](../../CHANGELOG.md) reconstructed from PRs #1–#41; [`RELEASE_NOTES.md`](../../RELEASE_NOTES.md) |
| Technical-debt register | MISSING → created | Medium | [`TECHNICAL_DEBT_REGISTER.md`](../../TECHNICAL_DEBT_REGISTER.md) |
| Risk register | MISSING → created | High | [`RISK_REGISTER.md`](../../RISK_REGISTER.md) |
| Sprint / iteration records | MISSING | Low | Delivery happens PR by PR; no sprint artefacts |
| Backlog file (epic/story/task level) | INCOMPLETE → created | High | §1.6 is iteration-level; decomposed in [`BACKLOG.md`](../../BACKLOG.md) |
| UAT plan and test cases | MISSING | Medium (before Iteration 1 release) | |
| E2E, accessibility and performance test plans | MISSING | Medium | Strategy exists in `docs/06` §28 |
| User manual / help content | MISSING | Low until real users | |
| Contributor guide (branching, PR, commit, review rules) | MISSING → created | Medium | [`CONTRIBUTING.md`](../../CONTRIBUTING.md), [`CODING_STANDARDS.md`](../../CODING_STANDARDS.md) |
| Threat model (registration/auth) | INCOMPLETE | High | Threat cases in `docs/02` §7.5; registration pre-hijacking review is listed as open |
| Data-retention and consent policy | MISSING | High (blocks real data) | Requires Privacy Owner |
| Content licensing / sourcing policy | MISSING | High (blocks real content) | |

## Phase 8 knowledge base (created 2026-12-11)

`README.md` (updated), `PROJECT_OVERVIEW.md`, `ARCHITECTURE.md`, `SYSTEM_DESIGN.md`, `DATABASE_DESIGN.md`, `API_DOCUMENTATION.md`, `SETUP_GUIDE.md`, `DEPLOYMENT_GUIDE.md`, `TESTING_GUIDE.md`, `SECURITY_GUIDE.md`, `CONTRIBUTING.md`, `CODING_STANDARDS.md`, `BACKLOG.md`, `ROADMAP.md`, `CHANGELOG.md`, `RELEASE_NOTES.md`, `TECHNICAL_DEBT_REGISTER.md`, `RISK_REGISTER.md`, `ADR_DECISION_LOG.md`, `HANDOVER_DOCUMENT.md`, `PROJECT_STATUS_REPORT.md` and `SESSION_HANDOVER_REPORT.md`, all at the repository root. The scores below are from the audit baseline, before these were added.

## Scores

| Dimension | Score (0–10) | Reasoning |
|---|---:|---|
| Requirements | 8 | Ten REQ files with testable acceptance criteria and explicit open questions |
| Architecture/design | 7 | Comprehensive target design and ADRs; lacks as-built view (now added) |
| Status accuracy | 8 | README, context, backlog and test map updated per PR |
| Operational | 2 | No deployment guide, runbooks or release notes |
| Governance | 3 | Owners, risks and policies largely unassigned |
| **Overall documentation quality** | **7** | |
