# REQ-004 — Previous-Year and Adaptive Practice

**Status:** Proposed  
**Priority:** Must for PYQs in Iteration 3; subsequent for adaptive selection in Iteration 6

**Actor:** Student; content administrator  
**Reason:** Students need attributable PYQ practice and adaptive question selection that targets learning gaps.

## Acceptance

- **AC-1:** Given licensed PYQ content has exam, year, paper, curriculum, difficulty, and provenance metadata, when a student filters or starts a full/subject/chapter/mixed paper, then only matching published content is selected and its source year remains visible.
- **AC-2:** Given a student has response history and a configured adaptive policy, when an adaptive test is generated, then the selection uses recorded accuracy, speed, mastery, coverage, and difficulty evidence and stores the policy version/rationale.
- **AC-3:** Given a non-repeat mode cannot find enough eligible questions, when generation runs, then it reports the shortage rather than silently violating the mode.

## Non-functional and data constraints

Permission: Students see only published, licensed questions; authors manage PYQ metadata only within assigned exam scope.  
Tenant scope: Performance history is student-owned; curriculum and paper metadata are exam-version scoped.  
Time: Generation follows the separately measured test-generation budget.  
Audit: Policy version and content versions used by each generated test are retained.  
Offline: Downloadable PYQ selections follow REQ-006 pack entitlement and expiry.  
Data retained: PYQ provenance/license and derived student exposure history follow `../privacy.md`.  
Accessibility: Filter controls and test content meet web/mobile accessibility targets in REQ-009.  
Recovery: Generated test snapshots are immutable and can be retrieved after interrupted requests.

Out of scope: Official rank/percentile claims based only on practice data.  
Open questions: Licensed PYQ sources, year coverage, adaptive weighting, mastery threshold, and fallback policy — Product/Content Owner unassigned; blocking.  
Design: `../02-system-architecture-and-data.md`; `../05-learning-engine-design.md`.  
Test map: `../testing/test-map.md`.

