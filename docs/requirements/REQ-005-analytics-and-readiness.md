# REQ-005 — Analytics and Readiness

**Status:** Proposed  
**Priority:** Must for basic dashboard statistics (Iteration 1) and test breakdowns (Iteration 2); subsequent for analytics and readiness (Iteration 4)

**Actor:** Student  
**Reason:** Students need understandable evidence about progress, weaknesses, and exam readiness.

Iterations 1–2 require a dashboard with the student's name/basic statistics and subject/topic test breakdowns; define exact fields, calculation rules and empty states in acceptance criteria before implementation. The acceptance criteria below cover the Iteration 4 analytics/readiness scope.

The synthetic web preview shows per-subject and per-topic correct, incorrect and skipped counts for the current sample, with accuracy calculated over answered questions only and unavailable when none were answered. Topic labels are sample metadata, not approved taxonomy, and small samples do not measure mastery. This is local and unofficial; production acceptance criteria and rules remain pending.

## Acceptance

- **AC-1:** Given one or more scored attempts exist, when a student requests an overview or trend, then aggregates are scoped to that student/exam/time range and show their calculation window and `computedAt`.
- **AC-2:** Given insufficient or stale evidence exists, when readiness is requested, then the service explains the limitation and does not imply a reliable prediction.
- **AC-3:** Given sufficient data and an approved model version, when readiness is calculated, then the response includes score/category, predicted score/range, trend, risk areas, improvement potential, model version, timestamp, and uncertainty.

## Non-functional and data constraints

Permission: Students access only their own analytics; admin aggregates require explicit scoped permission and minimization.  
Tenant scope: User/exam ownership is verified for each query.  
Time: Analytics may be asynchronous; freshness and compute delay limits must be approved and displayed.  
Audit: Model/version changes and administrative exports are auditable.  
Offline: Analytics require connectivity unless a separately approved read-only snapshot is cached.  
Data retained: Derived metrics and feature data follow the same deletion/retention policy as source responses.  
Accessibility: Charts require text/table alternatives, accessible legends, and non-color-only signals.  
Recovery: Failed analytics computation does not modify authoritative attempts or scores.

Out of scope: Guaranteed examination outcome, official rank, or uncaveated percentile prediction.  
Open questions: Calibration dataset, prediction method, minimum sample size, approved labels, and metric retention — Product/Data Science Owner unassigned; blocking.  
Design: `../02-system-architecture-and-data.md`; `../05-learning-engine-design.md`; `../api/v1.md`.  
Test map: `../testing/test-map.md`.

