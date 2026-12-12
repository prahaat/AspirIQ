# AspirIQ Coding Standards

These standards are derived from the code as it is written today and from the PKB Digital Solutions Engineering Standard 1.6 ([`docs/standards/engineering-standard-adoption.md`](docs/standards/engineering-standard-adoption.md)). Where the standard and this page conflict, the standard wins.

## 1. Language and tooling

| Rule | Enforced by |
|---|---|
| TypeScript everywhere; API compiles with `strict`, `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes` | `apps/api/tsconfig.json` |
| Web and mobile compile with `strict` | `tsconfig.json` per app |
| Prettier formatting (API, mobile) | `npm run format:check` |
| ESLint recommended + typescript-eslint recommended | `npm run lint` |
| Exact dependency versions plus a committed lockfile; `npm ci` only | Review (web dev dependencies still use ranges: debt DEBT-6) |
| Node.js 24.x | `engines`, CI pin |

## 2. Structure

- **Modular monolith.** Each feature owns its rules, data access and public surface. Do not import another feature's internals or query its tables directly; go through its public functions.
- **Rules are pure.** Validation and business rules take plain values and do not touch the framework, database, clock, network or environment (see `single-choice.ts`, `identity-input.ts`, `practice-model.ts`, `eligibility.ts`).
- **Controllers are thin.** They map HTTP to a feature flow and nothing else.
- **Shared code** goes in `platform/` (API) only when it is a mechanism used by a second feature, never a business policy.
- **Folder layout:** the target is `src/features/<feature>/` with a `feature.md` per feature ([`docs/02` §12–14](docs/02-system-architecture-and-data.md#12-backend-folder-structure)). The current `src/identity` and `src/questions` folders are pending decision TD-1 in [`BACKLOG.md`](BACKLOG.md). Follow whichever layout ADR-0005 selects.
- Keep UI components small. Split screens over about 300 lines; the two 900-line preview components are debt (DEBT-5).

## 3. Data access

- Use parameterised SQL only, never string-concatenated values.
- Put every multi-statement write inside `withTransaction`, and re-validate state inside the transaction before acting on it.
- Lock what you depend on: `FOR UPDATE` for rows you change, `FOR SHARE` for rows whose state must not change underneath you.
- Use optimistic concurrency (a `revision` column plus `WHERE revision = $expected`) for user-edited records.
- Use database time (`clock_timestamp()`) for expiries.
- Migrations are forward-only SQL files `NNNN_description.sql`; never edit an applied migration. Enforce invariants with constraints and triggers, not only in code.
- Published or immutable records are never updated; create a new version instead.

## 4. Errors and logging

- Domain errors are named classes (`QuestionDraftConflictError`, `AuthenticationFailedError`, …) with fixed, non-revealing messages.
- HTTP errors go through the global filter's envelope; never leak stack traces, SQL or input values.
- Log with a correlation ID, and never log secrets, tokens, passwords, answer keys or unnecessary personal data.
- Throw `TypeError` for invalid arguments at module boundaries, and validate bounds explicitly (see the lifetime checks).

## 5. Security in code

Follow [`SECURITY_GUIDE.md`](SECURITY_GUIDE.md). In particular: generate tokens with `crypto.randomBytes`, store hashes only, compare in constant time, and do equivalent work on failure paths to avoid timing leaks.

## 6. Testing

- Each module gets unit tests next to its peers (`test/`, `*.test.mjs`); database behaviour gets `test-db/` tests.
- Test failure paths, rollback and concurrency for anything stateful.
- Do not weaken a test to make it pass, and do not skip tests.

## 7. Design principles

SOLID, DRY (shared mechanisms only after a second real use), KISS, and clean architecture with dependencies pointing inward to rules. Prefer small, focused PRs, each tied to one backlog item.
