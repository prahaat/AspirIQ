# ADR 0005 — Feature Folder Layout for the API

**ID:** 0005  
**Status:** Proposed  
**Date:** 2026-12-12  
**Owner:** Unassigned; Technical Owner must accept  
**Links:** [ADR 0001](0001-modular-monolith.md), [backend folder structure](../02-system-architecture-and-data.md#12-backend-folder-structure), backlog item TD-1 in [`BACKLOG.md`](../../BACKLOG.md)

## Context

The design (`docs/02` §12) and the engineering standard specify feature-local modules under `apps/api/src/features/<feature>/`, each with a `feature.md`. The first API code put identity in `src/identity/` and question drafts in `src/questions/`, with no `feature.md`. The takeover audit (2026-12-11) found that this drift would be copied by every new module unless it was settled before the endpoint work began.

## Alternatives considered

- **Move the code to `src/features/<feature>/`** to match the design and standard.
- **Keep `src/<feature>/`** and amend the design to drop the `features/` level.
- **Defer the decision**, which leaves two patterns in use.

## Decision

Move the code to the documented layout now, while only two features exist:

- `src/features/identity/` (was `src/identity/`)
- `src/features/question-bank/` (was `src/questions/`; renamed to match the bounded context in `docs/02` §7.2)
- `src/platform/` stays for startup, composition and shared mechanisms.

Each feature has a `feature.md` that links its REQ, public surface, rules, data, tests and open gaps. Renaming individual files into the `contract/flow/rules/data/public` pattern happens incrementally, when a feature gains its HTTP contract (backlog TD-2 and ID-1), not as a separate refactor.

## Consequences

Paths in docs and tests change once. New features follow one pattern. Imports of `platform/` from features go up two levels. Compiled output moves to `dist/features/...`; nothing outside the repo depends on these paths.
