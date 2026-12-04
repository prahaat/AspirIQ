# ADR 0004 — PostgreSQL Authority and Durable Projections

**ID:** 0004  
**Status:** Proposed  
**Date:** 2026-12-04  
**Owner:** Unassigned; Technical Owner must accept before implementation  
**Links:** [REQ-008](../requirements/REQ-008-security-authorization-and-audit.md), [system architecture](../02-system-architecture-and-data.md), [event contracts](../api/events.md)

## Context

The design uses PostgreSQL, Redis, OpenSearch, object storage, background workers, and analytics projections. A test score or authorization decision must not depend on a stale cache or search index, and database changes must not lose required asynchronous work.

## Alternatives considered

- Treat each store as an equal source of truth.
- Synchronous writes across every store.
- PostgreSQL as authoritative state with transactionally recorded outbox events and rebuildable projections.

## Decision

PostgreSQL owns durable domain records. Redis is ephemeral and follows per-cache TTL/miss-fill/invalidation rules; OpenSearch and analytics are rebuildable projections; object storage holds private media after authorization. When a committed transaction requires publication, the outbox records the event in the same transaction. Consumers are idempotent, version-guarded, and observable.

## Consequences

The system has clear authoritative reads and recoverable projections. It must operate relay retries, dead-letter handling, reindex/rebuild procedures, retention/deletion propagation, and lag monitoring. No projection may decide final authorization or score.

