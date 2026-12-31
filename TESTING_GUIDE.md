# AspirIQ Testing Guide

Requirement-to-test traceability lives in [`docs/testing/test-map.md`](docs/testing/test-map.md); the test strategy is in [`docs/06-offline-and-operations.md` §28](docs/06-offline-and-operations.md#28-test-strategy). This guide explains how to run and write tests.

## Quick reference

| Part | Command (from the part's folder) | Count at `e20bedb` |
|---|---|---|
| API format, lint, build | `npm run format:check && npm run lint && npm run build` | — |
| API unit | `npm test` | 170 tests; gate ≥ 80% executed lines over loaded `dist` files (95.5% measured) |
| API database integration | `npm run db:migrate && npm run test:db` with `DATABASE_URL` set to an `aspiriq_test_*` database | 65 tests; files run one at a time (`--test-concurrency=1`) because they share one database and some tests change shared seed rows |
| Web | `npm run lint && npm run typecheck && npm test && npm run build` | 22 tests |
| Mobile | `npm run format:check && npm run lint && npm run typecheck && npm test && npx expo install --check && npx expo export --platform android` | 30 tests |
| Doc links | `python pipeline/check_docs.py` (repo root; checks tracked files) | — |
| Pipeline tooling | `python -m unittest discover -s pipeline -p 'test_*.py'`; `python -m unittest discover -s scripts -p 'test_*.py'` | — |

CI runs all of these on every PR via `.github/workflows/ci.yml` and reports a single **CI result** check.

## Test layout and frameworks

| Location | Framework | What it covers |
|---|---|---|
| `apps/api/test/*.test.mjs` | Node test runner, against compiled `dist/` | Pure rules, services with fake pools, HTTP app via `createApp()` |
| `apps/api/test-db/*.test.mjs` | Node test runner + real PostgreSQL | Constraints, triggers, transactions, rollback, concurrency, grant scoping |
| `apps/web/src/app/**/*.test.mjs` | Node test runner | Practice model, timer, notes, summary |
| `apps/mobile/src/**/*.test.mjs` | Node test runner + in-memory SQLite | Eligibility, scoring, storage bootstrap, synthetic content, import commit |
| `pipeline/`, `scripts/` | Python `unittest` | Doc checker, runner routing, run-order gate |

API unit tests import from `dist`, so run `npm run build` before `npm test`.

## Rules

1. **Database safety:** DB tests only run against databases named `aspiriq_test_*` and create their own records. Never point them at shared or production databases. Published exam versions are immutable by trigger, and audit events are append-only, so `exam-configuration.test.mjs`, `audit-events.test.mjs` `question-review.test.mjs` (reviews and published questions are permanent) `test-generation.test.mjs`, `test-attempts.test.mjs` and `test-scoring.test.mjs` (published templates, generated tests, attempts and results are permanent) leave those rows behind; codes carry a per-run suffix and assertions filter on the run's users and exams.
2. **Every acceptance criterion needs evidence.** When a PR implements or changes an AC, update its row in [`docs/testing/test-map.md`](docs/testing/test-map.md) and describe partial coverage honestly.
3. **API endpoints** need contract tests against [`docs/api/v1.md`](docs/api/v1.md), plus negative tests for guessed IDs, cross-owner access, invalid scopes, replays and provider failures where they apply.
4. **Security-sensitive code** (tokens, passwords, grants) needs tests for failure paths, rollback and concurrent changes, following the existing identity and question tests.
5. **No secrets in fixtures.** Use generated values. Gitleaks scans full history.
6. **Coverage:** keep the API gate at 80% or higher. It measures executed lines of loaded files, not changed lines, so make sure new modules are imported by tests.

## Not yet in place

The following are tracked in [`BACKLOG.md`](BACKLOG.md):

| Type | Backlog |
|---|---|
| API contract tests | TS-G1 in the gap analysis; written with each endpoint |
| E2E critical journey (Playwright for web; Detox/Maestro for mobile) | TS-5 |
| Accessibility automation (axe, keyboard, screen reader) | QA-1 |
| Load and performance tests | QA-2 |
| Device tests for SQLCipher, restart and recovery | MB-3 |
| Changed-line coverage | CI-2 |
| UAT plan and test cases | to be added before the Iteration 1 release |
