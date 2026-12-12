# Technical Debt Register

**Live document.** Add debt when it is knowingly taken on or discovered; close it in the PR that pays it off, with the PR number. Seeded by the takeover audit on 2026-12-11 at `e20bedb`.

Severity guidance: debt that blocks a backlog item is paid before that item starts.

| ID | Debt | Impact | Remedy | Backlog | Status |
|---|---|---|---|---|---|
| DEBT-1 | Folder structure vs. documented architecture | Inconsistent patterns as modules grow | ADR + move or amend docs | TD-1 | Open |
| DEBT-2 | Services not in DI; multiple pools | Blocks controllers; connection sprawl | Database and feature modules | TD-2 | Open |
| DEBT-3 | Unvalidated configuration | Late, unclear failures | Config schema | TD-3 | Open |
| DEBT-5 | Monolithic UI components | Hard to extend to auth and navigation | Split into screens/components | MB-1 | Open |
| DEBT-6 | Unpinned web dev dependencies and images | Non-reproducible builds | Exact pins and digests | TD-6, TD-7 | Open |
| DEBT-7 | Preview scoring rules live in web and mobile clients only | Risk of divergence from server scoring | Port to server capability scorers; clients display only | TS-3 | Open |

## Closed debt

| ID | Debt | Closed by |
|---|---|---|
| DEBT-4 | Stale stack/context docs (`STACK.md` web row, `docs/context.md` mobile row, REQ-001 summary and US-01, feature index, standards note) | #42 |
