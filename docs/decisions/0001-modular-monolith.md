# ADR 0001 — Start with a Modular Monolith

**ID:** 0001  
**Status:** Proposed  
**Date:** 2026-12-04  
**Owner:** Unassigned; Technical Owner must accept before implementation  
**Links:** [REQ-003](../requirements/REQ-003-test-delivery-and-scoring.md), [system architecture](../02-system-architecture-and-data.md)

## Context

AspirIQ has several domain capabilities but begins without an existing codebase or verified independent team/deployment needs. Immediate microservices would add network, deployment, data consistency, and on-call failure modes before scale or ownership boundaries are measured.

## Alternatives considered

- One modular monolith with feature boundaries.
- Microservices per domain from launch.
- A single unstructured application module.

## Decision

Start the NestJS API and workers as a modular monolith. Keep domain features behind public contracts; rules remain independent of frameworks, SQL, HTTP, clocks, and external services. Use separate deployments only when a measured scaling, permission, or release-cadence boundary justifies extraction.

## Consequences

The initial system is operationally simpler and transaction boundaries are explicit. Teams must enforce module boundaries and avoid cross-feature repository access. Extraction later requires published APIs/events and data ownership changes; it is not assumed to be free.

