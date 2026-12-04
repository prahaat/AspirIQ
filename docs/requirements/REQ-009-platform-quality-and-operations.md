# REQ-009 — Platform Quality and Operations

**Status:** Proposed  
**Priority:** Must  
**Actor:** Student, operator, development and release teams  
**Reason:** The service must remain usable, recoverable, observable, accessible, and safely deployable as practice load grows.

## Acceptance

- **AC-1:** Given the agreed peak workload and production-like data volume, when the performance workload runs on a release candidate, then API latency/error/throughput and web/mobile startup budgets meet approved thresholds with the workload and result recorded.
- **AC-2:** Given a critical journey fails or loses data, when alert thresholds are crossed, then an owned alert includes a runbook and a correlation ID can reconstruct the request path without exposing sensitive data.
- **AC-3:** Given a database backup is selected for recovery, when the documented restore exercise runs, then it meets the business-approved RPO/RTO and the result is recorded before production release.
- **AC-4:** Given a user completes a critical web/mobile journey, when keyboard, screen-reader, scalable-text, and supported-device checks run, then the user can complete it and understand loading, empty, error, and success states.

## Proposed non-functional targets (not approved commitments)

- API availability target 99.9% monthly; read p95 ≤ 300 ms and write p95 ≤ 500 ms, excluding AI/provider calls and large downloads.
- Proposed RPO ≤ 5 minutes and RTO ≤ 1 hour, subject to business approval and a successful restore exercise.
- Web target WCAG 2.2 AA; mobile uses platform accessibility APIs and assistive-technology verification.
- Mobile cold-start target/device class is not yet set. Launch concurrency, throughput, supported browser/OS matrix, data retention, log retention, and load-test dataset are not yet approved.
- Capacity tests use at least 2× the agreed peak only after the peak and dataset are supplied; do not treat an unmeasured target as passed.

Permission: Logs/metrics/traces follow least-privilege access and privacy policy.  
Tenant scope: No user/tenant identifiers in high-cardinality metric labels; access to traces is restricted.  
Audit: Deploys, access, restores, and configuration changes have release evidence.  
Offline: Mobile lifecycle tests cover network loss, process restart, migration, revocation, and recovery.  
Data retained: All copies, logs, backups, and projections are covered by `../privacy.md`; exact periods pending.  
Recovery: A tested backup/restore and rollback/forward plan is required before production.

Out of scope: Production launch until business targets, owners, privacy duties, release workflow, and recovery evidence are approved.  
Open questions: Peak workload, RTO/RPO approval, device/browser matrix, accessibility test owner, cold-start budget, log/audit retention, deployment host and on-call — Product/Technical Owners unassigned; blocking.  
Design: `../01-product-and-requirements.md`; `../02-system-architecture-and-data.md`; `../04-experience-design.md`; `../06-offline-and-operations.md`; `../pipeline/workflows.md`.  
Test map: `../testing/test-map.md`.

