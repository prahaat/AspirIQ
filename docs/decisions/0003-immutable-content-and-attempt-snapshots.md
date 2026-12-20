# ADR 0003 — Preserve Immutable Content and Attempt Snapshots

**ID:** 0003  
**Status:** Proposed  
**Date:** 2026-12-04  
**Owner:** Unassigned; Technical and Product Owners must accept before implementation  
**Links:** [REQ-002](../requirements/REQ-002-exam-and-question-content.md), [REQ-003](../requirements/REQ-003-test-delivery-and-scoring.md), [database design](../02-system-architecture-and-data.md)

## Context

Questions, scoring rules, and curricula may be corrected after a student has taken a test. Historical results must remain reproducible, while answer keys must not leak to clients or search projections.

## Alternatives considered

- Updating published rows in place.
- Copying the full question bank into every attempt.
- Immutable question/configuration versions and compact immutable test snapshots with stable version references.

## Decision

Published question, exam, template, and scoring-policy versions are immutable. A generated test stores its selected question-version IDs, ordering, marks, and policy version. Correct-answer material is stored separately and returned only through an authorized review operation after policy permits it.

## Consequences

Results remain auditable and scoring can be replayed against the original version. Storage and version lifecycle require explicit retention policies; any recalculation must be audited and must not silently overwrite the original result.


## Implementation status

While this ADR is still Proposed, the code already follows it: published exam versions (migration 0001), published and retired question versions (CT-3, migration 0010), published test template versions and generated test snapshots (TS-1, migration 0011) are immutable by database triggers. Test views never include answer keys. Attempt and result snapshots follow in TS-2 and TS-3. The owners still need to accept this ADR.
