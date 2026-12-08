# Offline, Delivery, Security, Test and Deployment Design

**Deliverables:** 25–29. **Status:** Proposed architecture, not a deployed system or release approval. Source contracts: [API](api/v1.md), [data and trust boundaries](02-system-architecture-and-data.md), [privacy](privacy.md), [workflow registry](pipeline/workflows.md), and [test map](testing/test-map.md).

## 25. Offline synchronization design

### Standalone mobile practice and content collection

The complete configurable mode is not implemented. A limited app preview now runs offline without an account or API using two project-created synthetic questions. They remain pending review and are excluded by default; the student must explicitly opt in to include them, and each question and the resulting local score is labeled unverified and unofficial. The preview saves completed snapshots, responses and results to the local SQLCipher-backed database and shows recent attempt summaries. It does not collect or verify external content, implement approved-content publishing, resume interrupted attempts, synchronize data or provide backup/recovery. The eligibility policy still assumes that input rights were established elsewhere. Device-side keys and results can be extracted or changed and must not feed authoritative rankings or server-managed results. The server-managed pack and sync design below remains unchanged. Switching modes must not silently overwrite or merge data; any future transfer requires an explicit, reviewed import and provenance policy.

The experimental pure single-choice scorer still drives the mobile offline sample flow. It creates a versioned snapshot from the eligibility policy and returns explicitly unofficial results with question-level and result-level unverified labels. The mobile sample UI presents a correct-answer count only; its unit scoring is not an exam scoring policy. The web preview separately includes one synthetic multi-correct sample scored by exact option-set match with no partial credit, one assertion-reason sample using single-choice scoring, and one numerical sample using exact numeric matching with no tolerance. These web examples are not registered as production capabilities or exam scoring policies. The mobile scorer requires a response or explicit skip and rejects invalid input and unsafe integer totals; the web preview treats empty responses as skipped and rejects invalid option IDs and numeric inputs. Source rights and snapshot inputs remain trusted assumptions, not verified evidence. Product scoring rules, authoritative submissions, result isolation and device tests are not implemented.

The app's sample flow uses an experimental storage bootstrap that configures SQLCipher and a random device-bound SecureStore key. It checks SQLCipher availability before keying the database, requires an initialization marker when reopening, and refuses to replace missing keys, missing databases, incomplete initialization or incompatible metadata. Concurrent opens through the same module share one connection; this does not coordinate separate JavaScript runtimes or processes, and callers must not close that shared connection or open additional connections without applying the key. An interrupted first initialization may require manual recovery rather than automatic reset. Expo Go does not include SQLCipher; a rebuilt native app is required. Device testing, recovery UX, single-writer coordination, backup exclusions, key lifecycle and security review remain release gates.

An experimental import function stores only two project-created synthetic questions in separate source, question, option and answer-key tables. Both are pending review; the app imports them once and does not overwrite existing rows. The function uses a synchronous transaction and requires exclusive use of the shared connection while it runs; other runtimes or in-flight native queries are not coordinated. Its schema is not an approved general content model. Tests use ordinary Node SQLite, including an in-memory catalog test and a file-backed attempt-history test, not SQLCipher or a device. No document parser, external-source importer, rights verification, real content, production migration or content-review workflow is included.

The device key is not a recovery backup: Android removes it on uninstall, while iOS Keychain persistence across reinstalls is not guaranteed. A restored database without its matching key is inaccessible. No key export, restore or automatic deletion is implemented. OS backup behavior for both the database and its sidecars remains a release blocker; do not assume SecureStore's Android backup exclusion excludes the database. Unit tests use mocks and do not establish native encryption or recovery behavior.

An experimental, non-user-facing import coordinator validates explicit rights and review confirmations, single-choice questions and required attribution, and passes only question fields and attribution to a storage adapter. It calls an original-deletion adapter only after the storage adapter reports a durable atomic commit, and distinguishes unavailable or unconfirmed deletion from successful deletion. The storage adapter must persist imported items as pending review; the deletion adapter must identify the user's original, not a picker cache copy. These adapters, document selection, parsing, OCR, review UI, persistence and deletion are not implemented. Do not connect this coordinator to real documents until the storage release gates above, platform deletion behavior and end-to-end recovery have been verified.

Google Drive or OneDrive may be selected as an optional encrypted backup/sync destination, using the user's own account and internet connectivity; local practice must not depend on either provider. Define user-controlled encryption keys, recovery and loss behavior, least-privilege provider access, conflict detection and explicit resolution before implementation. Preserve unsynced data on failure; never silently replace a newer copy. Cloud providers are external services, not server-free or offline storage.

The app should provide configured default sources and allow users to add sources. Only ingest content for which the relevant use, storage and redistribution rights are established; retain source, license, attribution, retrieval time and content version. No default source is approved yet. By default, newly collected questions and answers remain in a review queue and are excluded from tests until approved. A user may explicitly opt in to automatic inclusion of collected, unverified questions in their practice tests; label each such question and the resulting score as unverified, keep it in the review queue, and never treat it as approved content or an authoritative competitive result. The opt-in is off by default and can be disabled; automatic collection must not silently enable it. Manual collection and scheduled collection are required: device background scheduling is best-effort and requires connectivity, while an optional configured server can run its own scheduler. Surface unavailable permissions, missed schedules, source failures and pending review; do not claim exact offline scheduling or universal internet coverage. User-added sources require explicit rights validation, bounded parsing and network protections before they can be enabled.

Standalone AI explanations, official percentiles, online leaderboards and cross-device reconciliation are not available merely by selecting local storage; they require separately implemented and approved capabilities. Security, privacy, licensing, backup recovery and a verified source catalog remain release gates.

### Pack lifecycle and local protection

1. While authenticated and online, request an authorized test/PYQ pack and a single-device attempt lease. Server validates ownership, exam entitlement, published immutable test/question versions, licensing and device policy.
2. The manifest contains pack/grant ID, owner/device binding, test and content versions, creation/expiry, capabilities, payload hashes, server policy version and a server signature with signing-key ID. The client verifies integrity/signature against an approved trust root before activation; it never includes correct-answer keys.
3. Encrypt SQLite data and downloaded assets with a random device-local key protected by Keychain/Keystore via an audited Expo-compatible native library, with authenticated encryption and key rotation/recovery reviewed before implementation. Store no token in the database; exclude sensitive content and keys from OS backups as required. A failed encryption, insufficient storage, invalid signature or incomplete download must leave no active pack.
4. Save each user action in a local transaction together with its unique operation ID, per-attempt sequence, prior server revision, canonical payload and digest. Persist local attempt state and pending journal before reflecting a durable save. Survive app termination and migration; do not remove a pending operation until server acknowledgement is durably recorded.
5. On connectivity, obtain a valid session and send bounded, ordered batches to `POST /sync/operations`. For each operation, the server verifies principal, device/lease, entitlement, attempt state, item membership and timing policy; atomically records both accepted effect and receipt keyed by owner/device/operation ID. Same ID plus same digest returns the stored receipt; same ID plus another digest is a conflict. Sequence gaps, stale revisions, expired/revoked grant and unauthorized device return explicit per-operation outcomes.
6. The client commits each receipt locally before advancing its sync cursor. Retry transient errors with bounded backoff; process each attempt sequentially. A conflict preserves the journal, shows the server cursor and offers retry or an audited online support/lease-transfer flow; never silently overwrite server state. Submission is ordered after all prior answer operations and scored only once.

### Timing, result and revocation limitations

- An untrusted offline client cannot prove elapsed time, detect tampering, or learn about remote revocation while disconnected. Server-issued expiry and device clocks provide only bounded, imperfect controls; define clock-change, reboot, pause, offline grace, attestation and conflict policy before claiming exam-grade timing or enforcement. Server makes the final acceptance decision.
- Server-managed packs prohibit answer keys and require authoritative server scoring. Their offline UI may show captured answers and a pending result until synchronization; authoritative offline scoring remains a launch blocker unless Product and Security approve a different threat-modelled design. The separately configured standalone practice mode above permits local keys and unofficial offline results; it does not resolve the server-managed limitation.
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
| Answer keys / licensed assets | Server-managed mode: separate grants, protected scoring/review, authorized media URLs and no keys in test DTO, offline pack, index, cache or event. Standalone practice: local keys are accessible to the device owner; protect confidentiality and prohibit authoritative use | Server projection and role tests; standalone storage, labeling and result-isolation tests |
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
