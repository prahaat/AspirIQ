# REQ-010 — Exam and Product Extensibility Backlog

**Status:** Deferred  
**Priority:** Future  
**Actor:** Platform administrator; future mentor, parent, institute, teacher, and student roles  
**Reason:** The initial exam platform should support future examinations and product areas without coupling those features to NEET-specific code.

## Acceptance

- **AC-1:** Given a proposed exam uses existing registered question/render/scoring/selection capabilities, when an authorized administrator configures the exam and curriculum, then it can be validated and published without an exam-specific application release.
- **AC-2:** Given a new question type or execution capability is required, when it is proposed, then it remains unavailable until a reviewed software capability, client support, validation, and compatibility tests are released.
- **AC-3:** Given future forum, mentor, parent, institute, challenge, revision scheduler, spaced repetition, assignment, or teacher analytics work is proposed, when requirements are approved, then it uses explicit ownership/scope boundaries and does not rewrite existing attempt history.

## Non-functional and data constraints

Permission: New roles and scopes require explicit authorization requirements and negative tests.  
Tenant scope: Institute/organization tenancy is not assumed in the initial release.  
Time: None until a concrete feature is prioritized.  
Audit: Configuration publication and capability activation are audited.  
Offline: None until a mobile workflow is specified.  
Data retained: None until fields and purpose are approved.  
Accessibility: New user-facing flows must meet the approved platform accessibility target.  
Recovery: Existing immutable attempts and versions remain readable after new capabilities are introduced.

Out of scope: Implementing the named future product areas in this release.  
Open questions: Which examinations and backlog capabilities are prioritized — Product Owner unassigned; deferred.  
Design: `../02-system-architecture-and-data.md`.  
Test map: Not applicable until a backlog capability is approved.

