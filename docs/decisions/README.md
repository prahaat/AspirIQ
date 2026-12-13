# Architecture Decision Register

ADRs use four-digit, ascending IDs and are never renumbered or reused.

| ADR | Decision | Status |
|---|---|---|
| [0001](0001-modular-monolith.md) | Start with a modular monolith | Proposed |
| [0002](0002-data-driven-exam-capabilities.md) | Model exams as configuration over registered capabilities | Proposed |
| [0003](0003-immutable-content-and-attempt-snapshots.md) | Preserve immutable published content and attempt snapshots | Proposed |
| [0004](0004-source-of-truth-and-event-projections.md) | Keep PostgreSQL authoritative and use durable projections | Proposed |
| [0005](0005-feature-folder-layout.md) | Place API features under `src/features/<feature>/` with `feature.md` | Proposed |
| [0006](0006-opaque-access-tokens.md) | Opaque access tokens bound to sessions | Proposed |

**Next unused ADR:** `0007`. A named decision owner must accept each proposed ADR before implementation.

