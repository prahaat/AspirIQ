# REQ-002 — Exam and Question Content

**Status:** Proposed; AC-1 partly implemented for development (CT-1, #55: exam and curriculum configuration, publish, public catalog); AC-2 partly (CT-2, #57: single-choice draft API with taxonomy mapping); AC-4 partly (CT-3, #59: review, separation of duties, immutable publication and audit; no admin UI yet)  
**Priority:** Must  
**Actor:** Exam-scoped content author, reviewer, publisher  
**Reason:** Administrators need to manage licensed, accurate exam structures and question versions without exam-specific code for already-supported capabilities.

## Acceptance

- **AC-1:** Given an authorized author creates an exam using registered question, validation, scoring, and selection capabilities, when the configuration is validated and published, then the exam and curriculum version become available without an exam-specific application release.
- **AC-2:** Given a question uses a supported type, when a draft is validated, then its type-specific payload, taxonomy, answer key, provenance, asset rights, and required fields are checked; an unknown executable capability is rejected.
- **AC-3:** Given an import contains valid and invalid rows, when the author previews and commits it, then invalid rows and reasons are reported and no unapproved or partial publication occurs.
- **AC-4:** Given an author submits a question for review, when a reviewer approves it, then an immutable published version is created with actor/time/reason audit; stale drafts and prohibited self-approval are rejected.

## Non-functional and data constraints

Permission: Author, reviewer, and publisher permissions are separate and exam-scoped; published questions are student-readable only under test/review policy.  
Tenant scope: Exam scope is authorized from the principal, never trusted from a body/filter alone.  
Time: Upload sizes, batch sizes, and validation timeouts must be bounded before implementation.  
Audit: Draft changes, import, approval, publication, supersession, and retirement are audited.  
Offline: Published exam/test packs may be cached only under offline policy; answer keys are excluded.  
Data retained: Question provenance, license, versions, moderation, and assets follow `docs/privacy.md` and content-license decisions.  
Accessibility: Admin author/review/import workflows must be keyboard and screen-reader operable; question media requires alt text or an approved exception.  
Recovery: Import validation is previewable; publish is atomic; new versions preserve prior attempts.

Out of scope: Arbitrary administrator-uploaded executable scripts and automatic publication of AI-generated questions.  
Open questions: NEET content licensing, import schemas/limits, reviewer staffing, supported locales and exact approval workflow — Product/Content Owner unassigned; blocking.  
Design: `../02-system-architecture-and-data.md`; `../api/v1.md`.  
Test map: `../testing/test-map.md`.

