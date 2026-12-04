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

