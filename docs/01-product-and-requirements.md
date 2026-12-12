# AspirIQ Product and Requirements

**Product:** AspirIQ — Learn. Practice. Achieve.  
**Publisher:** PKB Digital Solutions  
**Initial examination:** NEET  
**Status:** Architecture baseline; decisions marked “Proposed” require product/security review before implementation.

## 1. Product Requirements Document

### 1.1 Product intent

AspirIQ is a multi-client examination-preparation platform for students, content administrators, and platform administrators. It combines configurable exam content, test delivery, performance analysis, revision guidance, and offline mobile practice. The first launch targets NEET, while exam definitions and curricula are data, not exam-specific application branches.

The launch architecture is a modular monolith with independently deployable web, mobile, and API clients. Module boundaries and asynchronous integration contracts should permit later extraction of high-load capabilities without making a distributed system a launch prerequisite.

### 1.2 Outcomes and measures

| Outcome | Initial measure |
|---|---|
| Students can practice reliably | Test start, pause/resume, submit, and result availability rates |
| Practice improves learning | Repeat-test score and accuracy trends by subject/topic |
| Weak areas are actionable | Share of completed attempts with attributed topic insights and revision actions |
| Question content is useful | Attempt, skip, report, timing, and quality-review metrics per published question version |
| Mobile practice survives connectivity loss | Offline attempt completion, sync success, and conflict rates |
| New exams are extensible | A configured exam using supported question and scoring capabilities can be published without an application release |

Numerical business targets, pricing, launch geography, and peak-concurrency estimates are product decisions still to be supplied. Capacity planning and final SLOs must be validated against those inputs.

### 1.3 Users and operating roles

| Persona | Primary needs |
|---|---|
| Student | Discover exam content, practice online/offline, understand results, revise weak areas, and control sessions/devices |
| Content administrator | Author, import, review, version, approve, publish, and retire exam content within assigned exam scope |
| Super administrator | Configure platform-wide policy, permissions, plans, exams, and operational analytics |
| Support/operator (restricted operational role) | Investigate service health and user-reported issues without routine access to answer keys or unnecessary personal data |

Roles are not interchangeable with user types. A user may hold more than one role; authorization is permission- and scope-based.

### 1.4 Product scope

**Initial product scope**

The product scope below is phased. The recommended first public release is limited to Iterations 1–3 in section 1.6; later capabilities are not first-release commitments. Offline architecture may be designed earlier, but student-facing offline downloads and synchronization are sequenced for Iteration 7.

- Student account lifecycle, session/device management, and exam selection.
- Data-driven exam/curriculum configuration and question-bank workflows.
- Fixed and adaptive test templates, test attempts, response capture, scoring, and review.
- Previous-year questions and papers as searchable, attributable question content.
- Performance, readiness, and question-quality metrics.
- AI tutor integration through a provider-neutral interface.
- Mobile offline test packs and synchronization as an architectural requirement; when the student-facing offline experience is released in Iteration 7, acceptance must include offline end-to-end testing.
- Standalone mobile practice without a hosted AspirIQ server: local question bank, answers, scoring and attempt history; optional encrypted Google Drive or OneDrive backup/sync. Content collection uses approved default sources and user-added sources; review is required by default, with an explicit opt-in to use clearly labeled unverified questions in practice tests.
- Admin web workflows, API documentation, monitoring, audit, backup, and deployment automation.

**Not part of this initial scope**

- Forum, mentor/parent/institute portals, daily challenge, revision scheduler, spaced-repetition scheduler, assignment management, and teacher analytics.
- Automatic generation or publication of unreviewed exam questions.
- Any claim that AI-generated explanations or predicted rank/percentile are authoritative or guaranteed.

### 1.5 Product principles and assumptions

1. Exam structures, scoring rules, supported test modes, and difficulty distributions are versioned data configurations.
2. Adding an exam composed from already-supported question, scoring, and delivery capabilities requires configuration and content, not exam-specific code.
3. Adding a new executable question type, scoring algorithm, or client interaction capability requires a reviewed software capability/plugin release. Metadata alone cannot safely create new executable behavior.
4. Published question and test versions are immutable. Corrections create new versions; existing attempts retain the versions they saw.
5. Scores are deterministic from the stored test snapshot, response snapshot, and scoring-rule version. Analytics and predictions may be recomputed and are labeled with model/version and calculation time.
6. Server-managed exams do not trust clients with answer keys; their offline packs omit keys and require server scoring. In the separate standalone practice mode, keys and scoring are local and results are explicitly unofficial: device owners can extract or alter them. Standalone results cannot be accepted as authoritative competitive results. Security review and content licensing are required before release.
7. Legal basis, data residency, retention periods, child/guardian consent obligations, and exam-content licensing must be resolved for each launch jurisdiction before production.

### 1.6 Prioritized delivery backlog

This sequence adopts the supplied development strategy. **Priority P0 is the foundation prerequisite; the recommended first public release combines Iterations 1–3.** Iterations 4–9 follow that release; Iterations 10–15 are future scope. P0–P15 determine delivery order. The M/S/F requirement labels below describe whether scope is required for the first public release, subsequent releases, or future backlog; broad requirements are staged by acceptance criteria when they span iterations.

| Priority | Iteration / target | Backlog scope | Requirement mapping | Status |
|---|---|---|---|---|
| P0 | Iteration 0 — Foundation Sprint (2-week target) | NestJS/PostgreSQL, Redis and Docker; authentication and RBAC foundations; Next.js design/theme/routing; mobile navigation and auth-screen foundations; CI/CD, environments and monitoring. Foundation work alone provides no student access. | REQ-001, REQ-008, REQ-009 | In progress — API/PostgreSQL, local Docker Compose, process liveness and PostgreSQL readiness checks, password/identity/RBAC schema groundwork, registration and email-verification endpoints behind a development-only flag (rate limited, dev mailbox), and a responsive Next.js web shell exist; a production email provider, sign-in and auth enforcement, account/API-backed web workflows, and full monitoring/environment evidence remain outstanding. |
| P1 | Iteration 1 — MVP Alpha | Register/login/forgot password; student dashboard with name/basic statistics; NEET exam, subject, topic and chapter configuration; single-correct MCQs; full mock and subject tests; score/accuracy results; admin exam and question CRUD. | REQ-001, REQ-002, REQ-003, REQ-005 | In progress — mobile and web practice demos use synthetic questions and unofficial results; web dashboard aggregates sample attempts in memory until refresh. Internal registration creates email-only pending accounts, with credentials set by the verification-token holder. Internal password-based session creation revalidates the account and stores a hashed refresh credential; refresh, revocation and public sign-in are not implemented. Single-choice drafts have revision-checked edits and exam-scoped author checks. These foundations are not exposed as APIs and do not complete registration, sign-in or authoring. Reviewed NEET content, end-to-end authorization, publication, persistent account stats, server-managed full/subject tests, saved attempts and admin tools remain pending. |
| P2 | Iteration 2 — MVP Beta | Timer/auto-submit, question palette, mark for review and bookmarks; multi-correct, assertion-reason and numerical questions; subject/topic analysis; CSV, Excel and JSON question imports. | REQ-002, REQ-003, REQ-005 (basic breakdown; acceptance criteria to add), REQ-007 | Prototype preview — the local synthetic web player includes multi-correct, assertion-reason and numerical samples with preview-only scoring, a question palette, in-memory review markers, a one-minute-per-question countdown with local auto-submit, tab-memory bookmarks, and subject/topic breakdowns of the current sample. Server-enforced timing, account-owned persistent bookmarks, production capability registration/scoring, account-backed subject/topic analysis, imports, and reviewed content remain pending. Import schemas and limits require approval. |
| P3 | Iteration 3 — Version 1.0 | PYQs with year/subject/topic filters; wrong-question and revision modes; result review with explanation, correct answer and notes. | REQ-002, REQ-003, REQ-004 (PYQ); add acceptance criteria for wrong-question/revision modes and student notes | Prototype preview — web results show synthetic sample answers and explanations, separate fresh retries for incorrect and skipped questions, and editable question notes held only in the current app session. PYQs, account-backed revision history, production review/notes and acceptance criteria remain pending. |
| P4 | Iteration 4 — Version 1.5 | Accuracy/score/chapter/subject trends; identify weak subjects/topics/chapters; basic readiness and improvement trend. | REQ-005 | Not started. |
| P5 | Iteration 5 — Version 2.0 | AI tutor: post-test weak areas, suggested topics and improvement guidance, with approved-provider, safety and evaluation controls. | REQ-006 AC-1; add acceptance criteria for post-test coaching before implementation | Not started. |
| P6 | Iteration 6 — Version 2.5 | Adaptive mock tests using attempt history, accuracy and time; weak-area tests; strict non-repeat and wrong-question-priority policies. | REQ-003, REQ-004 AC-2–3 | Not started. |
| P7 | Iteration 7 — Version 3.0 | Download tests/PYQs; offline attempts/results; background synchronization and conflict recovery. | REQ-006 AC-2–5 | Prototype only — standalone offline practice is not Iteration 7 delivery. |
| P8 | Iteration 8 — Version 3.5 | Question correct/incorrect/skip/time analytics; identify poor/easy/hard questions; admin review/retirement recommendations. | REQ-007 AC-2–3 | Not started. |
| P9 | Iteration 9 — Version 4.0 | Global/state/district leaderboards; XP, levels, badges, streaks; test/study reminders. Define privacy and eligibility rules before launch. | REQ-007 AC-4; create acceptance criteria for leaderboards and gamification | Not started. |
| P10 | Iteration 10 — Future | Discussion forum and doubt resolution. | REQ-010 | Not started. |
| P11 | Iteration 11 — Future | Parent and mentor dashboards. | REQ-010 | Not started. |
| P12 | Iteration 12 — Future | Institute portal and coaching management. | REQ-010 | Not started. |
| P13 | Iteration 13 — Future | Multi-tenant schools. | REQ-010 | Not started. |
| P14 | Iteration 14 — Future | Spaced-repetition engine. | REQ-010 | Not started. |
| P15 | Iteration 15 — Future | AI study planner. | REQ-010 | Not started. |

Iteration 0 remains incomplete: the API/PostgreSQL foundation, mobile shell, CI, local Docker Compose services, process liveness and PostgreSQL readiness checks, web shell, password/identity/RBAC schema groundwork and registration and verification endpoints behind a development-only flag exist; a production email provider, sign-in endpoints and authorization enforcement, account/API-backed web workflows, and full monitoring/environment evidence remain outstanding. Production authentication is explicitly disabled until its provider, launch jurisdictions, and security policy are approved. Iteration 7's source-collection behavior (REQ-006 AC-6) remains deferred until assigned.

The selected authentication model is password-based with a provider-neutral email adapter; the delivery vendor, launch jurisdictions, and security policy remain TBD. Do not enable production authentication until these are approved. The first public-release target remains Iterations 1–3; later features must not be pulled into that launch by broad requirement labels alone.

## 2. Software Requirements Specification

### 2.1 System context

Clients are a responsive Next.js web application (student and admin surfaces) and a React Native/Expo mobile application. Both use a versioned NestJS REST API. PostgreSQL is the source of truth; Redis is an ephemeral cache/coordination layer; S3-compatible storage holds authorized media; OpenSearch is a rebuildable search projection. External identity, email/SMS, push, and AI providers are accessed through adapters.

### 2.2 Constraints and external interfaces

- TypeScript for web, mobile, and API; PostgreSQL for durable relational data.
- REST API versioned under `/api/v1`; `docs/api/` is the contract source of truth and the runtime DTOs/generated OpenAPI must conform to it.
- All API timestamps are ISO 8601 UTC; IDs are UUIDs; monetary values, if introduced, use integer minor units plus ISO currency.
- External providers are replaceable adapters. Provider-specific tokens and secrets never reach clients.
- Media access uses short-lived signed URLs after authorization.
- Search results are not authoritative for permissions or scoring; records are revalidated against PostgreSQL and the requesting principal.
- Administrative imports are asynchronous, validated, auditable jobs with a downloadable row-error report.

### 2.3 Functional requirements

The stable `REQ-###` files are the requirement source of truth. Priority is **M** = required for the first public release (Iterations 1–3) or a cross-cutting release gate, **S** = subsequent release (Iterations 4–9), and **F** = future backlog (Iterations 10–15). The delivery sequence in section 1.6 splits requirements that span multiple iterations; defer acceptance criteria outside the selected release scope.

| Requirement | Priority | Coverage |
|---|---:|---|
| [REQ-001 Identity and sessions](requirements/REQ-001-identity-and-sessions.md) | M | Verified email with password sign-in, device sessions, profile and exam preference (OTP/OAuth and social login are out of scope until approved) |
| [REQ-002 Exam and question content](requirements/REQ-002-exam-and-question-content.md) | M | Configuration-driven exam/curriculum, supported question types, moderation, versioning and imports |
| [REQ-003 Test delivery and scoring](requirements/REQ-003-test-delivery-and-scoring.md) | M | Test generation, attempt lifecycle, deterministic scoring and review |
| [REQ-004 Previous-year and adaptive practice](requirements/REQ-004-pyq-and-adaptive-practice.md) | M for PYQs (Iteration 3); S for adaptive tests (Iteration 6) | PYQ provenance/filters, non-repeat policy and adaptive selection |
| [REQ-005 Analytics and readiness](requirements/REQ-005-analytics-and-readiness.md) | M for basic dashboard statistics (Iteration 1) and test breakdowns (Iteration 2; acceptance criteria to add); S for analytics/readiness (Iteration 4) | Basic statistics, performance trends, readiness score, predictions and uncertainty |
| [REQ-006 AI tutor and offline sync](requirements/REQ-006-ai-tutor-and-offline-sync.md) | S (AI tutor Iteration 5; offline sync Iteration 7) | Provider-neutral tutor, encrypted offline packs and recoverable synchronization |
| [REQ-007 Learning tools and question quality](requirements/REQ-007-learning-tools-and-quality.md) | M for bookmarks (Iteration 2); S for question intelligence (Iteration 8) and notifications (Iteration 9) | Bookmarks, quality analytics, notifications; leaderboard/gamification acceptance criteria remain to be added |
| [REQ-008 Security, authorization and audit](requirements/REQ-008-security-authorization-and-audit.md) | M | Scoped permissions, row isolation, sensitive action audit and abuse controls |
| [REQ-009 Platform quality and operations](requirements/REQ-009-platform-quality-and-operations.md) | M | Measurable service, accessibility, privacy, recovery and observability requirements |
| [REQ-010 Extensibility backlog](requirements/REQ-010-extensibility-backlog.md) | F | Future exam capabilities and deferred product areas |

### 2.4 Non-functional requirements

These are proposed acceptance targets, to be verified against expected launch load and business requirements before production sign-off.
They are design baselines, not approved service commitments. Their measurable acceptance criteria and unresolved owners are tracked in [REQ-009](requirements/REQ-009-platform-quality-and-operations.md).

| Quality attribute | Proposed target / requirement |
|---|---|
| Availability | API monthly availability target: 99.9%, excluding published maintenance windows; define SLO measurement and error budget before launch. |
| Latency | At expected launch load, API read p95 ≤ 300 ms and write p95 ≤ 500 ms, excluding external AI/provider latency and large downloads. Test generation and final scoring receive separately measured budgets. |
| Capacity | Establish forecast peak concurrent attempts, request rate, media egress, and tenant/exam data volume before sizing. Load tests shall include synchronized exam start/submit spikes at 2× forecast peak. |
| Durability | PostgreSQL automated point-in-time recovery target RPO ≤ 5 minutes and documented restore test; proposed service recovery target RTO ≤ 1 hour, subject to hosting design. |
| Security | TLS in transit; managed encryption at rest; OWASP ASVS/API Security baseline; secrets in a managed secret store; least privilege; MFA for privileged users; periodic dependency and penetration testing. |
| Privacy | Minimize personal data; purpose-limit analytics; support retention/deletion/export obligations; document provider processing and jurisdiction-specific consent. |
| Accessibility | Web target WCAG 2.2 AA; keyboard and screen-reader operation; scalable text and accessible contrast. Mobile controls expose accessible labels and status. |
| Offline reliability | Sync operations are idempotent and recoverable after process termination/network loss. A local encrypted database key is held in platform secure storage. |
| Maintainability | Enforce module ownership, typed API contracts, migrations, structured logs, traces, and test gates. No direct cross-module database writes except documented shared contracts. |
| Portability | Containers are OCI-compatible; configuration is environment-based; Kubernetes is a supported deployment target but not required for local development. |
| Search | OpenSearch is a derived index with documented reindex/backfill and lag monitoring; PostgreSQL remains the source of truth. |
| AI quality | AI output has safety, relevance, hallucination, latency, and cost evaluation gates. Failure of AI must not block test submission or deterministic scoring. |
| Observability | Metrics, logs, traces, SLO alerts, job failure alerts, audit access, and correlation IDs exist without logging secrets, OTPs, raw tokens, or answer keys. |
| Compatibility | Supported browser, Android, and iOS versions are declared per release; API changes are additive or versioned and mobile clients tolerate temporary offline operation. |

## 3. Detailed use cases

### UC-01 — Register and start a student session

**Actors:** Student, identity provider/OTP provider.  
**Preconditions:** Registration is enabled; exam catalog is published.  
**Main flow:** Student submits an email → server verifies ownership → student chooses a name and password → server activates the account and assigns the approved default role → student signs in and selects an exam. Registration and verification endpoints exist for development (dev mailbox delivery); production delivery, sign-in, sessions and exam selection remain planned.
**Alternates/errors:** Expired/invalid OTP is rejected and rate-limited; duplicate identity is not silently merged; OAuth state/nonce mismatch fails; provider outage returns retryable error; disabled exam cannot be selected.  
**Postconditions:** A user, identity, and revocable session exist; authentication events are audited.

### UC-02 — Configure and publish exam content

**Actors:** Content administrator, reviewer.  
**Preconditions:** Actor has exam-scoped author/reviewer permissions.  
**Main flow:** Author creates exam/curriculum and test policy versions → imports or authors question drafts → validation checks schema, answer key, taxonomy, asset rights, and duplicate candidates → reviewer inspects changes → reviewer approves → publisher creates immutable published versions and search/outbox events.  
**Alternates/errors:** Invalid rows remain uncommitted with row errors; author cannot approve own changes if separation-of-duties policy is enabled; publication fails atomically on stale version or missing required mappings; corrections create a successor version.  
**Postconditions:** Published content is queryable; prior attempts retain their original version references.

### UC-03 — Generate and take a test

**Actors:** Student, test-generation/scoring services.  
**Preconditions:** Student is authorized for the exam; template is published; eligible questions exist.  
**Main flow:** Student chooses test mode/options → server checks eligibility and creates a test snapshot → client receives only permitted question payloads → responses and navigation state are saved → server enforces deadline and attempt state → submit is idempotent → deterministic scorer persists result and breakdown → client displays result and review allowed by policy.  
**Alternates/errors:** Insufficient eligible questions produces a clear selection error rather than repeating silently; network interruption permits retry and response recovery; repeated submit returns the same result; post-deadline mutation is rejected; a scoring failure is queued/retried and surfaced as pending, not fabricated success.  
**Postconditions:** Attempt, response history/current responses, scoring version, and result are auditable.

### UC-04 — Take and synchronize an offline test

**Actors:** Student, mobile app, sync API.  
**Preconditions:** User has downloaded an authorized pack and device storage is available.  
**Main flow:** App verifies pack/version and license/expiry → stores encrypted payload locally → student takes or resumes under offline policy → app journals versioned operations with unique IDs → on connectivity, app uploads operations in batches → server validates entitlement, signature/version, attempt policy, and idempotency → server returns accepted/rejected/conflict status per operation → app retains unsynced work until acknowledged.  
**Alternates/errors:** Expired/revoked pack is blocked according to policy; retrying the same operation does not duplicate it; invalid operations are quarantined for user/support resolution; local data is not deleted before a durable server acknowledgement.  
**Postconditions:** Sync status is inspectable; server-side attempt state is authoritative after reconciliation.

**Standalone alternative:** Without an AspirIQ server or account, the student uses eligible, licensed content in encrypted local storage, takes the test and receives an unofficial local result. Optional encrypted cloud backup is independent of test-taking. Internet collection and the review-by-default or unverified opt-in follow the requirements in [offline design](06-offline-and-operations.md); local results are not authoritative server results.

### UC-05 — Review performance and readiness

**Actors:** Student, analytics/readiness services.  
**Preconditions:** At least one scored attempt exists.  
**Main flow:** Student opens analytics → server returns aggregates scoped to the student and selected exam/time range → readiness service uses versioned features and rules → UI shows score/category, trend, risks, prediction interval, and data timestamp → student opens a topic and receives linked practice/revision suggestions.  
**Alternates/errors:** Sparse data returns “insufficient data” with a reason; stale asynchronous aggregates show their `computedAt`; model failure does not alter historical scores.  
**Postconditions:** No recommendation is presented as a guarantee or as an official examination rank.

### UC-06 — Moderate question quality

**Actors:** Content administrator, reviewer.  
**Preconditions:** Question version has usage data or reports.  
**Main flow:** Admin filters health metrics → opens question with aggregate evidence and report context → requests review, reclassifies, edits successor version, or retires it → reviewer approves the action → audit and search projections update.  
**Alternates/errors:** A recommendation is not an automatic content change; restricted personal data in reports is redacted; a question used in active attempts cannot be hard-deleted.  
**Postconditions:** Content status/history and decision rationale are recorded.

## 4. User stories and acceptance criteria

| ID | Story | Acceptance criteria |
|---|---|---|
| US-01 | As a student, I want to sign in with my verified email and password so my progress is recoverable. | Given verified identity proof, when sign-in succeeds, then the service creates a device-bound session; given invalid proof, when submitted, then no session is created; given multiple sessions, when I revoke one, then only that session is invalidated. |
| US-02 | As a student, I want to resume a test after a network interruption so I do not lose answers. | Given a saved response, when connectivity returns, then the latest acknowledged response is restored; given the same retry, when resubmitted, then no duplicate response is created; given an expired attempt, when changed, then the server rejects the mutation. |
| US-03 | As a student, I want a test that revisits weak topics without needlessly repeating mastered items. | Given eligible history and a published policy, when a test is generated, then unseen/weak-area preferences are applied and the policy version is recorded; given insufficient eligible questions, when generation runs, then shortage is returned without silent policy relaxation. |
| US-04 | As a student, I want a breakdown by subject/topic and difficulty so I can plan revision. | Given a scored attempt, when I open its result, then each breakdown maps to the attempted content version and displays the metric window; given aggregation is pending, when shown, then the UI labels its freshness. |
| US-05 | As a student, I want to download a test pack and sync later so connectivity does not prevent practice. | Given an authorized pack, when downloaded, then local data is encrypted and tied to the device; given interrupted sync, when retried, then acknowledged operations are not duplicated and unacknowledged work remains; given a conflict, when received, then a recovery action is shown. |
| US-06 | As an author, I want to import questions and fix row-level issues before publication. | Given a file with valid and invalid rows, when previewed, then each invalid row has a reason and no data is published; given a corrected file, when committed, then the import is atomic and audited. |
| US-07 | As a reviewer, I want to compare question versions and approve content independently. | Given a draft and published predecessor, when reviewed, then content/provenance/mapping differences are visible; given stale or self-authored content where separation applies, when approval is attempted, then publication is denied. |
| US-08 | As an administrator, I want to add an exam using existing capabilities without a software release. | Given an exam config using registered capabilities, when validated and published, then it is versioned and available; given an unknown executable capability, when submitted, then it is rejected. |
| US-09 | As a super administrator, I want role changes and sensitive operations audited. | Given a privileged change, when committed, then the actor, action, scope, timestamp, and correlation ID are recorded; given an unauthorized actor, when attempting the change, then it is denied and logged without sensitive values. |
| US-10 | As a student, I want AI explanations to be useful but clearly distinguished from verified answer content. | Given an approved provider and authorized context, when an explanation is returned, then it is labeled and versioned; given provider failure or unsafe output, when requested, then no score/answer key is changed and a safe failure is shown. |
| US-11 | As a content administrator, I want quality metrics to flag potentially poor questions. | Given sufficient question usage, when quality metrics are viewed, then denominator/window and evidence are shown; given a retirement recommendation, when displayed, then content remains unchanged until human approval. |
| US-12 | As an operator, I want service health and sync failures to be observable without exposing student secrets. | Given a critical action, when it is logged, then a correlation ID links the path and sensitive values are redacted; given an owned SLO threshold is crossed, when alerting triggers, then the named operator receives the runbook-linked alert. |

