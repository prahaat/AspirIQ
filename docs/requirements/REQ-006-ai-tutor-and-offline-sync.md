# REQ-006 — AI Tutor and Offline Sync

**Status:** Proposed  
**Priority:** Subsequent (AI tutor in Iteration 5; offline sync in Iteration 7); source-collection AC-6 is not yet sequenced

**Actor:** Student; AI provider; mobile client  
**Reason:** Students need explanations and the ability to practice when internet access is unreliable.

## Acceptance

- **AC-1:** Given an authorized question/result context and an approved provider configuration, when an explanation is requested, then the response is labeled as generated, tied to the content/prompt/model versions, validated and safely rendered; provider failure never blocks scoring/submission.
- **AC-2:** Given a student has an authorized offline pack, when they take/resume an attempt offline, then the encrypted local journal survives process termination and unacknowledged operations are retained until server acknowledgement.
- **AC-3:** Given an operation is replayed with the same ID/hash, when synchronization occurs, then its effect is not duplicated; a changed payload, stale revision, or unauthorized device returns an explicit conflict and preserves the local operation for recovery.
- **AC-4:** Given eligible, licensed content is available locally and standalone mode is selected, when a student takes and submits a test without a server or internet, then encrypted local storage retains the attempt, answer key and history, and displays a locally computed result labeled unofficial after restart.
- **AC-5:** Given an optional user-selected Google Drive or OneDrive backup, when backup/sync fails or conflicts, then local data remains intact and the user receives an actionable error or conflict; local practice remains available without the provider.
- **AC-6:** Given a permitted configured default or user-added source, when a manual or scheduled scan retrieves new questions and answers, then provenance and license are retained and items remain excluded from tests until reviewed by default. If the student explicitly opts in, unverified items may be included in their practice tests, with question and result labeled unverified; they remain pending review and cannot enter authoritative competitive results. Disabling the opt-in prevents further inclusion. Device schedules are best-effort and require connectivity; a configured server may schedule independently.

## Non-functional and data constraints

Permission: Server tutor context and offline pack grants are limited to the authenticated student and licensed content; standalone use requires permitted content.

Tenant scope: Server-managed user/device/attempt ownership and pack entitlement are verified during download and sync.

Time: Provider timeout, retry, concurrency, and cost budgets require an approved provider design.  
Audit: AI provider/model/prompt version and sync outcomes are recorded without unnecessary prompt/answer text.  
Offline: Server-managed attempts bind one active offline writer to one device; conflict and transfer rules are described in `../02-system-architecture-and-data.md`. Standalone backup conflicts require a separate policy.

Data retained: No personal data is sent to an AI provider until an ADR names allowed fields and provider retention. Local keys use platform secure storage; retention/deletion is unresolved.  
Accessibility: Offline status, sync errors, AI-generated labels, and recovery actions are accessible.  
Recovery: Sync is idempotent; app data is not deleted before durable acknowledgement; failed sync remains visible.

Out of scope: Unreviewed AI answer-key changes, autonomous actions, and model-generated content publication.  
Open questions: Approved AI provider/model, allowed context fields, provider retention, prompt/evaluation set, local encryption library, pack expiry, default source licenses, backup key recovery, and standalone threat model — AI/Security/Product Owners unassigned; blocking.

Standalone local scoring has an experimental, pure single-choice implementation, but it is not connected to practice or persistence and is not security-approved. Server-managed offline authoritative results remain blocked by the answer-key protection constraint.

Design: `../api/v1.md`; `../02-system-architecture-and-data.md`; `../05-learning-engine-design.md`; `../06-offline-and-operations.md`.  
Test map: `../testing/test-map.md`.

