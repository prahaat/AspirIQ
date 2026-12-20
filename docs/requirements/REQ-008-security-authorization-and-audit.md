# REQ-008 — Security, Authorization, and Audit

**Status:** Proposed; AC-3 audit store implemented for development (AZ-1, #56); AC-4 partly (TS-3, #62: answer keys only in the owner's post-submission review, placeholder policy)  
**Priority:** Must  
**Actor:** Student, scoped administrator, super administrator, operator  
**Reason:** Student data, answer keys, identity, and privileged content actions require enforceable isolation and accountability.

## Acceptance

- **AC-1:** Given a caller is unauthenticated, disabled, or lacks permission/scope, when they request a protected resource/action, then the request is denied before data is returned or changed.
- **AC-2:** Given a valid user from another owner/scope guesses a resource ID or alters a filter, when they read, search, export, or mutate it, then the operation is denied (or masked as 404 per contract) and database RLS also prevents access.
- **AC-3:** Given a privileged role/content/scoring change occurs, when it commits, then an append-only audit record contains actor, action, scope, timestamp, correlation ID, and safe change evidence without credentials or answer keys.
- **AC-4:** Given answer content is requested before review policy permits it, when delivery occurs, then the correct answer key is not included in the response, index, cache, event, or client pack.

## Non-functional and data constraints

Permission: Deny by default; RBAC grants include resource scope and operation-specific conditions; privileged users use MFA/step-up.  
Tenant scope: Initial scope is student ownership and exam-scoped admin grants; RLS is forced for user-owned data using a non-owner app role.  
Time: Rate limits, upload size, and external-call timeouts must be approved and enforced.  
Audit: Security failures, role changes, exports, publication, and scoring-policy changes are audited; retention period is pending.  
Offline: Device refresh secrets use platform secure storage; offline content is encrypted and bounded by entitlement.  
Data retained: Inventory and lifecycle controls are in `../privacy.md`; owners/retention not approved.  
Accessibility: Authorization failures present a clear, accessible next step without leaking resource existence.  
Recovery: Revocation, key rotation, backups, audit review, and restore procedure require a named owner/runbook.

Out of scope: Trusting client-side permissions, arbitrary administrator impersonation, or production access from personal accounts.  
Open questions: Named Technical/Backup/Security Owners, IAM system, audit retention, penetration-test plan, data residency and incident response — Engineering/Security Owner unassigned; blocking.  
Design: `../api/v1.md`; `../02-system-architecture-and-data.md`; `../06-offline-and-operations.md`; `../privacy.md`.  
Test map: `../testing/test-map.md`.

