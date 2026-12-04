# ADR 0002 — Data-Driven Exams over Registered Capabilities

**ID:** 0002  
**Status:** Proposed  
**Date:** 2026-12-04  
**Owner:** Unassigned; Technical and Product Owners must accept before implementation  
**Links:** [REQ-002](../requirements/REQ-002-exam-and-question-content.md), [REQ-010](../requirements/REQ-010-extensibility-backlog.md), [system architecture](../02-system-architecture-and-data.md)

## Context

AspirIQ must add exams with different curricula, scoring rules, and test structures without writing exam-specific branches, while preventing administrators from introducing arbitrary executable behavior.

## Alternatives considered

- Exam-specific code branches.
- Arbitrary administrator-provided scripts.
- Versioned configuration validated against a registry of reviewed executable capabilities.

## Decision

Represent exam/curriculum structure, supported question types, difficulty labels, test policies, and scoring configuration as versioned data. Runtime rendering, validation, scoring, and selection are selected only from a reviewed capability registry. A configuration cannot upload or execute code. A capability not already registered requires a software release and client compatibility tests.

## Consequences

New exams using existing capabilities can be configured without an application release. Novel question or scoring behavior still requires reviewed code. Configuration schema evolution, capability compatibility, and publication validation are release responsibilities.

