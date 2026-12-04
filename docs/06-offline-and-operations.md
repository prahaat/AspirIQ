# Offline, Delivery, Security, Test and Deployment Design

**Deliverables:** 25–29. **Status:** Proposed architecture, not a deployed system or release approval. Source contracts: [API](api/v1.md), [data and trust boundaries](02-system-architecture-and-data.md), [privacy](privacy.md), [workflow registry](pipeline/workflows.md), and [test map](testing/test-map.md).

## 25. Offline synchronization design

### Pack lifecycle and local protection

1. While authenticated and online, request an authorized test/PYQ pack and a single-device attempt lease. Server validates ownership, exam entitlement, published immutable test/question versions, licensing and device policy.
2. The manifest contains pack/grant ID, owner/device binding, test and content versions, creation/expiry, capabilities, payload hashes, server policy version and a server signature with signing-key ID. The client verifies integrity/signature against an approved trust root before activation; it never includes correct-answer keys.
3. Encrypt SQLite data and downloaded assets with a random device-local key protected by Keychain/Keystore via an audited Expo-compatible native library, with authenticated encryption and key rotation/recovery reviewed before implementation. Store no token in the database; exclude sensitive content and keys from OS backups as required. A failed encryption, insufficient storage, invalid signature or incomplete download must leave no active pack.
4. Save each user action in a local transaction together with its unique operation ID, per-attempt sequence, prior server revision, canonical payload and digest. Persist local attempt state and pending journal before reflecting a durable save. Survive app termination and migration; do not remove a pending operation until server acknowledgement is durably recorded.
5. On connectivity, obtain a valid session and send bounded, ordered batches to `POST /sync/operations`. For each operation, the server verifies principal, device/lease, entitlement, attempt state, item membership and timing policy; atomically records both accepted effect and receipt keyed by owner/device/operation ID. Same ID plus same digest returns the stored receipt; same ID plus another digest is a conflict. Sequence gaps, stale revisions, expired/revoked grant and unauthorized device return explicit per-operation outcomes.
6. The client commits each receipt locally before advancing its sync cursor. Retry transient errors with bounded backoff; process each attempt sequentially. A conflict preserves the journal, shows the server cursor and offers retry or an audited online support/lease-transfer flow; never silently overwrite server state. Submission is ordered after all prior answer operations and scored only once.

### Timing, result and revocation limitations

- An untrusted offline client cannot prove elapsed time, detect tampering, or learn about remote revocation while disconnected. Server-issued expiry and device clocks provide only bounded, imperfect controls; define clock-change, reboot, pause, offline grace, attestation and conflict policy before claiming exam-grade timing or enforcement. Server makes the final acceptance decision.
- The product requires offline result viewing, but the current security baseline prohibits answer keys in packs and requires authoritative server scoring. These cannot be met simultaneously by simply shipping keys or a hidden scoring algorithm. **Launch blocker:** Product and Security must approve a threat-modelled offline scoring/review approach, or approve a scope change. Until then, offline UI may show captured answers and a clearly labeled pending result only; it must not claim to satisfy the offline-results requirement.
- Expired packs are blocked per approved policy; local logout/revocation invokes a verified key/content wipe where possible. Remote revocation cannot reach an offline device; server rejects a revoked grant on reconnect. Device loss, corrupted DB, restore from backup, account deletion and explicit transfer require documented recovery and retention policies. Never wipe unacknowledged responses silently.

### Sync response and state model

The existing API inventory names the endpoint; the detailed wire schema is **proposed** and must be adopted in `docs/api/v1.md` with contract tests before implementation. Each batch response needs per-operation ID, outcome (`accepted`, `duplicate`, `conflict`, `rejected`), durable receipt/cursor when applicable, safe code and retry guidance; rejected/conflicting operations are never success-shaped. Local states: `pending → sending → acknowledged` or `pending/sending → conflict/rejected`; only explicit audited user/support resolution can abandon conflicted work.

Required tests: kill after local journal commit, crash between server commit and response, duplicate ID with same/different digest, batch gap/out-of-order, expired/revoked lease, other user's device, clock rollback/reboot, network interruption, DB migration, full disk, corrupted ciphertext, and answer-key absence in pack/database/logs.

## 26. CI/CD design

Current repository reality is recorded in [workflow registry](pipeline/workflows.md): CI and Doc run on PRs and `main` and their merge-commit runs passed. They cover documentation-checker unit tests, relative inline links and a pinned secret scan; they do **not** implement app validation, full skill routing, deployment or standards-complete release gating.

| Phase | Pipeline behavior | Gate/evidence |
|---|---|---|
| Current documentation baseline | CI/Doc on every PR and `main`, plus manual; least-privilege hosted runner and pinned dependencies | Stable `CI result`, link check and secret-scan job must finish successfully; branch protection still requires owner configuration |
| Application foundation | Pin toolchains and lockfiles; run real format/lint/typecheck/unit/build commands from each manifest; database integration on isolated disposable services | Require each applicable check; failed/queued/skipped required tests never appear as passing |
| Integration/security | Add contract and cross-user/RLS tests, dependency/license/SAST scans, migrations, E2E and measured coverage | Record actual commands, test data, reports, retention, owners and release thresholds |
| Distribution | Add APK/AAB or IPA/XCArchive only for actual supported application targets, with appropriate OS/toolchain, protected signing, version/provenance and artifact retention | Manual/controlled build; identify signing mode and approval; no mobile artifacts are claimed today |
| Deployment | Only once target, commands, health and rollback are approved: immutable build → staging → smoke → manually approved production, with environment isolation and audit | Verify exact commit/artifact digest, migration compatibility, protected environment and independent approval |

The attached pipeline skill is a design input for runner selection, optional gate/bundle/care and manual deploy. Those mechanisms are not yet integrated. Before enabling self-hosted execution for PR code, separate trusted and untrusted execution, deny secrets and deployment access to untrusted jobs, verify runner isolation/cleanup and prevent routing a privileged token to untrusted code. Do not silently skip an applicable job for unavailable runners. No deployment route or runner settings are changed by this design.

Changes to CI definitions and scripts must themselves be reviewed and tested. Require `CI result`, Doc, and standards-required PR provenance via protected-branch settings once configured; repository owners must validate rules, reviewer independence and bypass permissions. Record actual workflow run URLs in the registry, not design claims.

## 27. Security architecture

| Boundary / asset | Required controls | Verification |
|---|---|---|
| Client → API | TLS, validated JWT/session, bounded input, rate limits, secure cookie/CSRF web flow, PKCE/state/nonce OAuth, OTP replay/rate protection | Expired/replayed tokens, invalid state, enumeration and rate-limit tests |
| User/administrator → data | Deny-by-default permission + resource/ownership scope and server-side state checks; forced PostgreSQL RLS with transaction-local verified context; non-owner/non-BYPASSRLS runtime roles | Cross-user and cross-exam API plus RLS read/write tests |
| Answer keys / licensed assets | Separate database grants; protected scoring/review flow; short-lived authorized media URLs; no keys in test DTO, offline pack, index, cache or event | Payload, role, projection and pack inspection tests |
| Admin imports and uploads | Scoped grants, type/size/row limits, validated metadata, isolated non-executing parsers, malware/content checks where supported, private storage | Fuzz/malformed/oversized cases; unauthorized publish/import tests |
| Internal services / providers | Separate workload identities, least-privilege secrets manager, network restrictions, timeouts, redacted logs, provider ADR and privacy review | Credential rotation, provider outage/injection, secret scanning and log checks |
| Deployment / operations | Separate environments and identities, audited protected production approvals, encrypted DB/backups/storage, key rotation, WAF and vulnerability management | Independent review, restore and recovery drills, access reviews, penetration test before launch |

Record a threat model and abuse cases per critical flow, plus audit actor/action/resource/scope/time/correlation and safe before/after hashes. Never log OTPs, tokens, student response content, answer keys or provider secrets. Exports and downloads are authorized at request and retrieval; deletion propagates to projections and copies according to approved legal/backup policy. Assign security/privacy incident owners, data residency and child-consent rules before production.

## 28. Test strategy

All test paths and application commands remain planned; [test map](testing/test-map.md) is the acceptance source. Synthetic data only. Unit tests cover pure selection/scoring, readiness/quality denominators and sync state transitions. API contract tests verify DTOs, error envelope, pagination, compatibility and ownership. Disposable-PostgreSQL integration tests exercise transaction/outbox idempotency, ordinary-role RLS, migrations and concurrent submissions. Device E2E covers online/offline attempts, process restart, background sync and accessibility on approved devices; browser E2E covers student/admin flows, keyboard and screen-reader journeys.

| Category | Required cases / pass evidence |
|---|---|
| Unit/property | Exact scoring snapshots, non-repeat and shortage, bounded weights, sparse evidence, quality denominators, duplicate/out-of-order operations |
| API/security | Unauthenticated/cross-user/cross-exam guessed IDs, invalid grants, answer-key exclusion, OTP replay, malicious uploads, auth rate limits and audit redaction |
| Integration | Real PostgreSQL non-owner RLS, atomic outbox/receipt, concurrency, provider failures, projection rebuild and migration from populated/empty databases |
| UI/mobile | Test player state, timer accessibility, result review, sync conflicts, offline encryption, process kill, assistive technology and dark/light contrast |
| Performance/load | Agreed peak and realistic content/data volume; synchronized start/save/submit and 2× peak; record error rate, throughput, p95/p99, saturation and bottlenecks |
| Recovery/security | Backup/PITR restore exercise; failure injection, worker retries, dependency/secret/SAST scans and independent security testing |

Proposed targets: API read p95 ≤300 ms, write p95 ≤500 ms, RPO ≤5 minutes, RTO ≤1 hour and 99.9% monthly availability; these are not approved SLOs and must be measured on approved infrastructure/workload. Browser/OS matrix, peak concurrency, time budgets, numeric security/accessibility thresholds, retention, and test ownership remain unresolved. Record release candidate SHA, environment, tool versions, data, run URL, defects and sign-offs; no launch when required evidence is absent.

## 29. Production deployment architecture

```mermaid
flowchart LR
  Clients[Web and mobile] --> Edge[DNS / CDN / WAF / TLS ingress]
  Edge --> Web[Next.js web]
  Edge --> API[NestJS API replicas]
  API --> DB[(Managed PostgreSQL)]
  API --> Cache[(Redis)]
  API --> Media[(Private S3-compatible storage)]
  API --> Search[(OpenSearch projection)]
  DB --> Relay[Outbox relay / queue]
  Relay --> Worker[Isolated workers]
  Worker --> DB
  Worker --> Search
  Worker --> Providers[Approved external providers]
  API --> Obs[Logs / metrics / traces]
  Worker --> Obs
  DB --> Backup[Encrypted backups / PITR]
```

Isolate development, staging and production accounts/networks, keys and data. Edge terminates TLS under approved policy; API/web/worker containers are immutable and stateless, with private data services and narrowly scoped workload identities. Kubernetes is a supported option, not an already selected target. Web/API and workers scale separately using measured CPU/latency/queue signals; capacity, regions, ingress topology, service providers and budgets require approval.

**Delivery:** build once with digest and SBOM where required; deploy identical artifact to staging, apply backward-compatible expand migration with separate migration role, verify health/synthetic journeys and observe; promote the approved digest manually to protected production after independent approval. Roll back application version only when schema compatibility permits; destructive contract migrations wait until old versions are gone and have a tested forward/recovery plan. No automatic production deployment is authorized.

**Operations:** structured redacted logs, traces and low-cardinality metrics; alert on API error/latency SLO, database saturation, queue lag/dead letters, backup age, failed sync and scoring backlog. Each alert needs an owner, severity, runbook, paging route and incident escalation. Report projection freshness separately from authoritative scoring. Document access, maintenance and key rotation.

**Backup and disaster recovery:** managed encrypted PostgreSQL backups plus WAL/PITR; independently protected offsite copies subject to residency policy. Back up versioned object storage/configuration and required signing/key material under approved KMS recovery controls; rebuild Redis/OpenSearch and analytics from source rather than treating them as authoritative. Regularly restore a selected backup into an isolated environment, verify data integrity, RLS/roles, assets and key availability, record achieved RPO/RTO, then reconcile/replay outbox events safely. Test regional-loss failover and failback only against an approved recovery topology. Retention, actual cadence, regional topology and recovery owners are pending; no recovery objective is claimed met.
