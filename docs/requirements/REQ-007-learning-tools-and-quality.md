# REQ-007 — Learning Tools and Question Quality

**Status:** Proposed  
**Priority:** Must for bookmarks in Iteration 2; subsequent for question intelligence in Iteration 8 and notifications in Iteration 9

**Actor:** Student; content administrator  
**Reason:** Students need organized revision resources, while administrators need evidence to improve question quality.

## Acceptance

- **AC-1:** Given a student bookmarks a published question/topic/chapter, when they view or remove bookmarks and collections, then only their own bookmark data changes.
- **AC-2:** Given a question version has sufficient usage evidence, when quality metrics are calculated, then attempt/correct/incorrect/skip/time/report counts and window/denominator are displayed with a review recommendation.
- **AC-3:** Given an AI or metric rule recommends retiring/reclassifying a question, when the recommendation appears, then no content change occurs until an authorized human reviews and approves it.
- **AC-4:** Given a student changes notification preferences or opts out, when a reminder is scheduled, then only allowed content is delivered and no answer or sensitive result is exposed on a lock screen.

## Non-functional and data constraints

Permission: Bookmarks are owner-scoped; quality dashboards are exam-scoped; content retirement requires a publisher/reviewer grant.  
Tenant scope: All student collections are bound to owner; quality aggregates reveal no unnecessary individual response.  
Time: Notification delivery windows, quality calculation freshness, and leaderboard refresh require product approval.  
Audit: Question report decisions and content lifecycle changes are audited; notifications keep delivery outcome only as needed.  
Offline: Bookmarks can be read from local cache only if encrypted and synchronized under an explicit rule; otherwise none.  
Data retained: Report content is redacted; quality source events and leaderboard data follow `../privacy.md`.  
Accessibility: Collection management, charts, notification controls, and status messages are accessible.  
Recovery: Quality recommendations are reproducible by metric/model version; notification retries are idempotent.

Out of scope: Automatic retirement, public leaderboard launch without privacy/abuse policy, and push without opt-in/permission handling.  
Open questions: Bookmark target policy, quality-score thresholds, report retention, leaderboard opt-in, notification provider, and XP abuse controls — Product/Content Owner unassigned; blocking.  
Design: `../02-system-architecture-and-data.md`; `../05-learning-engine-design.md`; `../api/v1.md`.  
Test map: `../testing/test-map.md`.

