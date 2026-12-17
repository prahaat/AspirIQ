# AspirIQ Project Overview

**Product:** AspirIQ — Learn. Practice. Achieve.
**Publisher:** PKB Digital Solutions
**First examination:** NEET (India medical entrance)
**Stage:** Foundation (Iteration 0) with Iteration 1–3 user-experience previews. Not approved for real users or production data.
**Last reviewed:** 2026-12-11 (takeover audit)

## What AspirIQ is

A web, mobile and API platform for competitive-exam preparation. Students take exam-accurate mock tests, review answers and explanations, track weak areas and practise offline. Exams, curricula, question types and scoring rules are versioned data, so a new exam that uses existing capabilities needs configuration and content rather than a software release.

## Who it is for

| Persona | Needs |
|---|---|
| Student (NEET aspirant, possibly a minor) | Practise online and offline, understand results, revise weak areas, control devices |
| Content administrator (author, reviewer, publisher; exam-scoped) | Author/import questions, review independently, publish immutable versions |
| Super administrator | Configure exams, plans, roles and platform policy |
| Support operator | Investigate issues without routine access to answer keys or unnecessary personal data |

## Roadmap at a glance

| Release | Iterations | Highlights | State |
|---|---|---|---|
| Foundation | 0 | API, database, identity/RBAC groundwork, CI, web and mobile shells | In progress |
| First public release | 1–3 | Accounts, NEET catalog, admin content tools, full/subject mock tests, timer, palette, bookmarks, four question types, imports, PYQs, result review, revision modes | Previews only; server features pending |
| Subsequent releases | 4–9 | Trends and readiness, AI tutor, adaptive tests, offline packs and sync, question-quality analytics, leaderboards and reminders | Not started (standalone mobile practice prototype exists) |
| Future | 10–15 | Forum, parent/mentor dashboards, institute portal, multi-tenancy, spaced repetition, AI study planner | Not scheduled |

Authoritative backlog: [`docs/01-product-and-requirements.md` §1.6](docs/01-product-and-requirements.md#16-prioritized-delivery-backlog). Decomposed backlog with estimates: [`BACKLOG.md`](BACKLOG.md).

## What works today

- **Web preview** (`apps/web`): synthetic practice with single-choice, multi-correct, assertion-reason and numerical questions, palette, countdown with auto-submit, bookmarks, subject/topic breakdown, explanations, retries and notes. All in memory; nothing is saved.
- **Mobile preview** (`apps/mobile`): offline standalone practice on an encrypted on-device database with two synthetic questions, opt-in for unreviewed content, local unofficial scoring and saved attempts. Needs a native build.
- **API** (`apps/api`): health endpoints and OpenAPI; registration, email-verification, sign-in, `/auth/me`, refresh, logout, session-management, exam-administration and question-authoring endpoints behind `AUTH_ENABLED`, plus a public published-exam catalog (development only, with Redis rate limits, a dev mailbox and opaque bearer tokens); an internal, tested single-choice question-draft repository that is not exposed over HTTP yet.
- **Pipeline:** CI on every PR (API, web, mobile, PostgreSQL integration, doc links, secret scan), manual Android preview APK.

## Health snapshot

Overall **4.4 / 10**: strong architecture, documentation and test hygiene on a foundation that is about 15–20% of the way to the first public release. Details: [`docs/takeover/07-health-assessment.md`](docs/takeover/07-health-assessment.md).

## Blocking decisions (need people, not code)

Product Owner, Security/Privacy Owner and a distinct Backup Owner; launch jurisdiction, data residency, child/guardian consent and retention; NEET content licensing; authentication policy values and email provider; hosting provider. See [backlog epic E0](BACKLOG.md#e0--governance-and-launch-decisions-p0).

## Repository map

| Path | Contents |
|---|---|
| `apps/api` | NestJS API, SQL migrations, unit (`test/`) and DB integration (`test-db/`) tests |
| `apps/web` | Next.js App Router web app |
| `apps/mobile` | Expo / React Native app |
| `docs/` | Requirements, design, API contract, ADRs, privacy, test map, pipeline registry |
| `docs/takeover/` | Takeover audit reports (discovery, inventories, backlog, gaps, health) |
| `.github/`, `scripts/`, `pipeline/` | Workflows, runner routing, doc-link checker |
| `artefacts/` | Logos and the original build prompt |

## Key documents

- **Start here:** [`HANDOVER_DOCUMENT.md`](HANDOVER_DOCUMENT.md)

- Getting started and tests: [`README.md`](README.md)
- Architecture (as-built vs. designed): [`ARCHITECTURE.md`](ARCHITECTURE.md)
- System design (how the code works): [`SYSTEM_DESIGN.md`](SYSTEM_DESIGN.md)
- Database design: [`DATABASE_DESIGN.md`](DATABASE_DESIGN.md)
- Handover context and owners: [`docs/context.md`](docs/context.md)
- Technology stack: [`STACK.md`](STACK.md)
- Requirements: [`docs/requirements/`](docs/requirements/REQ-001-identity-and-sessions.md) (REQ-001…REQ-010)
- Test traceability: [`docs/testing/test-map.md`](docs/testing/test-map.md)
