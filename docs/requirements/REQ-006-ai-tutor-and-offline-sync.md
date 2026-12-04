# REQ-006 — AI Tutor and Offline Sync

**Status:** Proposed  
**Priority:** Must  
**Actor:** Student; AI provider; mobile client  
**Reason:** Students need explanations and the ability to practice when internet access is unreliable.

## Acceptance

- **AC-1:** Given an authorized question/result context and an approved provider configuration, when an explanation is requested, then the response is labeled as generated, tied to the content/prompt/model versions, validated and safely rendered; provider failure never blocks scoring/submission.
- **AC-2:** Given a student has an authorized offline pack, when they take/resume an attempt offline, then the encrypted local journal survives process termination and unacknowledged operations are retained until server acknowledgement.
- **AC-3:** Given an operation is replayed with the same ID/hash, when synchronization occurs, then its effect is not duplicated; a changed payload, stale revision, or unauthorized device returns an explicit conflict and preserves the local operation for recovery.

## Non-functional and data constraints

Permission: Tutor context and offline pack grants are limited to the authenticated student and licensed content.  
Tenant scope: User/device/attempt ownership and pack entitlement are verified during download and sync.  
Time: Provider timeout, retry, concurrency, and cost budgets require an approved provider design.  
Audit: AI provider/model/prompt version and sync outcomes are recorded without unnecessary prompt/answer text.  
Offline: One active offline writer is bound to one device per attempt; conflict and transfer rules are described in `../02-system-architecture-and-data.md`.  
Data retained: No personal data is sent to an AI provider until an ADR names allowed fields and provider retention. Local keys use platform secure storage; retention/deletion is unresolved.  
Accessibility: Offline status, sync errors, AI-generated labels, and recovery actions are accessible.  
Recovery: Sync is idempotent; app data is not deleted before durable acknowledgement; failed sync remains visible.

Out of scope: Unreviewed AI answer-key changes, autonomous actions, and model-generated content publication.  
Open questions: Approved AI provider/model, allowed context fields, provider retention, prompt/evaluation set, local encryption library, pack expiry, and offline scoring policy — AI/Security/Product Owners unassigned; blocking.  
The requested offline result display is not satisfied by the current server-only scoring design; an approved solution preserving answer-key controls, or an approved scope change, is a release blocker.  
Design: `../api/v1.md`; `../02-system-architecture-and-data.md`; `../05-learning-engine-design.md`; `../06-offline-and-operations.md`.  
Test map: `../testing/test-map.md`.

