# REQ-003 — Test Delivery and Scoring

**Status:** Proposed; AC-1 and AC-2 implemented for development (TS-1, #60: published templates, seeded immutable snapshots, shortage errors); AC-3 implemented for development (TS-2, #61: idempotent saves, revision conflicts, server deadline) with placeholder pause/deadline/attempt-limit rules; AC-4 implemented for development (TS-3, #62: scored once in the submit transaction from stored snapshots, repeat submits return the same result) with placeholder rounding  
**Priority:** Must  
**Actor:** Student  
**Reason:** Students need reliable practice and reproducible scores with no lost or duplicated responses.

## Acceptance

- **AC-1:** Given a published template and enough eligible questions, when a student requests a test, then the service stores an immutable test snapshot with selected question versions, ordering, scoring policy, and selection version.
- **AC-2:** Given constraints cannot be satisfied, when the test is generated, then the service reports the shortfall and does not silently repeat questions or relax policy.
- **AC-3:** Given an active attempt, when a student saves or retries a response, then the current response and revision are returned idempotently; stale revisions return a conflict without overwriting newer data.
- **AC-4:** Given a submitted attempt, when scoring completes, then marks, negative marks, accuracy, skips, timing, and breakdowns are calculated once from the stored snapshots; repeated submit returns the same result.

## Non-functional and data constraints

Permission: Students may read/write only their own tests and attempts; answer keys are unavailable before policy permits review.  
Tenant scope: Attempt owner and selected exam entitlement are checked on each object operation.  
Time: Proposed API p95 budgets are in `../01-product-and-requirements.md`; validate under the measured synchronized-start/submit workload before release.  
Audit: Test generation policy/version, start, pause/resume, submit, scoring version, and administrative recalculation are recorded.  
Offline: Online response retries are supported; offline behavior is covered in REQ-006.  
Data retained: Test/attempt/response/result retention and deletion are unresolved in `../privacy.md`.  
Accessibility: Test navigation, question state, timers, errors, and result review must be operable and announced accessibly.  
Recovery: Client retries are idempotent; deadline/state are server-authoritative; scoring failure is visible as pending/error, never success-shaped.

Out of scope: Client-side authoritative scoring and retroactive score changes without an audited recalculation.  
Open questions: Test pause/deadline rules, attempt limits, entitlement policy, score rounding, and concurrent-device policy — Product Owner unassigned; blocking.  
Design: `../02-system-architecture-and-data.md`; `../api/v1.md`.  
Test map: `../testing/test-map.md`.

