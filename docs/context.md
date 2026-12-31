# Project Context

**Product:** AspirIQ — Learn. Practice. Achieve.  
**Publisher:** PKB Digital Solutions  
**Project state:** API foundation with liveness, PostgreSQL readiness, and OpenAPI; product APIs remain unimplemented.
**Standards:** PKB Digital Solutions Engineering Standard 1.6 and Architecture Handbook 1.6, pinned at commit [`2a1fe94b3d116a482f2fc835d2f2c149db7d2f66`](https://github.com/prahaat/pkb-digital-solutions-engineering-standards/tree/2a1fe94b3d116a482f2fc835d2f2c149db7d2f66).

## Product and users

AspirIQ is planned as web, mobile, API, and worker components for student exam preparation, beginning with NEET. Main users are students, exam-scoped content authors/reviewers/publishers, support operators with limited access, and platform administrators.

## Components and external systems

| Component/system | State |
|---|---|
| Next.js web application | Responsive shell and synthetic practice with a question palette, local countdown, tab-memory bookmarks and notes, sample explanations, and retries of incorrect or skipped questions from the current sample; attempts, bookmarks and notes are unofficial and reset on refresh. Accounts, reviewed content, API-backed tests, and saved results are not implemented |
| NestJS REST API and workers | Liveness, PostgreSQL readiness, OpenAPI, internal pending registration, email verification and password-based session creation, and a single-choice draft repository with validation, revision-checked edits and exam-scoped author checks exist. `POST /auth/register` and `POST /auth/verify-email` exist behind `AUTH_ENABLED` for development (Redis rate limits that fail closed, dev mailbox adapter). `POST /auth/login` and `GET /auth/me` (opaque bearer tokens, ADR 0006) exist the same way. Refresh rotation, logout and session management (ID-3) exist the same way. Exam and curriculum administration (`/admin/exams`, CT-1) exists the same way, and the public `GET /exams*` catalog serves published versions. Privileged changes are written to an append-only `audit_event` table (AZ-1). Question drafts have an admin API with topic mapping (`/admin/questions`, CT-2) and a review, publication and retirement workflow with separation of duties (CT-3) behind `AUTH_ENABLED`. Test templates and seeded test generation from published questions (TS-1) and attempts with idempotent answer saves and a server deadline (TS-2, placeholder timing rules) exist the same way; submission, scoring and post-submission review (TS-3, placeholder rounding and review rules) exist the same way. No client calls these yet. A production email provider and other product endpoints are not implemented |
| Expo/React Native mobile application | Standalone offline practice preview: SQLCipher-encrypted local storage with the key in secure storage, two synthetic questions pending review with explicit opt-in, local unofficial scoring, saved attempts, and reviewed-import commit safeguards (no import UI). Device encryption/restart behaviour is unverified; navigation, accounts, API access and sync are not implemented |
| PostgreSQL | Exam catalog, identity/RBAC, single-choice draft and email-verification challenge migrations, isolated integration tests, and a bounded runtime readiness probe exist; authorized publishing, answer-key role separation and production environment remain unimplemented |
| Redis, private S3-compatible storage, OpenSearch | Planned; exact managed services and environments not selected |
| Email, push, AI providers | Planned adapters; providers and data-processing terms not selected. Password-based authentication is planned but its endpoints are not implemented |

## Data, exposure, and tenant model

**Proposed risk tier:** High, pending Technical Owner assessment. The product is intended to be internet-facing and will process identity/contact data, student responses, learning analytics, and potentially data relating to minors. It also has privileged content administration, answer keys, offline device storage, file uploads, and external AI/provider boundaries.

**Tenant model:** Initial release is student-owned data plus exam-scoped administrator grants; no institute tenant is in the initial scope. Future organization/institute tenancy requires a reviewed requirement and authorization/data-isolation design before implementation.

**Data sensitivity:** Personal and learning data are restricted; authentication tokens, OTP material, answer keys, and provider credentials are highly restricted. No production data may be used in local development or committed.

## Critical journeys

1. Register/sign in and revoke a device session.
2. Configure, review, and publish an exam/question version.
3. Generate, take, submit, score, and review a test.
4. Take an authorized mobile test offline and synchronize it safely.
5. View performance/readiness insights and request an AI explanation.

## Owners and obligations

- **Technical Owner:** Prabeesh, nominated by the user; agency assignment and access verification remain pending.
- **Backup Owner:** Unassigned. The user also named Prabeesh as backup, but GOV-4 requires a distinct qualified employee with verified build/diagnose/restore/release capability.
- **Product Owner / requirement-question owner:** Unassigned.
- **Security/privacy owner:** Unassigned.
- **Launch jurisdiction, data residency, legal basis, child/guardian consent, content licensing, and retention obligations:** Unconfirmed; resolve before storing real student data or launching externally.

The user directed development to proceed and stated runners are properly set up; no time-bound exception was supplied or claimed. Distinct backup ownership, GenZRunnerManager setup/smoke evidence, and applicable engineering gates remain unverified. These are readiness blockers, not implied approvals. Do not treat this foundation as authorization to deploy, onboard real users, or process production data.

## Development handover

The immediate priority is P1: a usable NEET mock-practice product. Use the [prioritized backlog](01-product-and-requirements.md#16-prioritized-delivery-backlog) for scope and progress, and the [test map](testing/test-map.md) for implemented evidence and gaps. Update both and this context when a PR changes the state or next steps; describe prototypes and unintegrated building blocks accurately.

- Continue the question-bank foundation: `apps/api/src/features/question-bank/question-drafts.ts` stores validated drafts and answer keys transactionally with revision-checked edits. It checks active users for the `question.author` permission scoped to the actual exam and holds grant locks until commit. The actor ID must come from verified server-side authentication, which does not exist yet; never accept it from a client. No permissions or roles are seeded. Add authenticated authoring, audit and database-role separation, then capability, taxonomy, rights, provenance, independent review and publication. Only draft status is currently allowed; no reviewed NEET content is supplied.
- Complete identity and authorization: `apps/api/src/features/identity/registration.ts` creates an email-only pending identity and challenge. The token holder chooses a display name and password in `apps/api/src/features/identity/email-verification.ts`; activation stores the hash and `student` role atomically, replacing any credential on a legacy pending account. Pending identities can receive a new challenge; earlier challenges remain usable until expiry or activation, which needs policy approval. This mitigates attacker-selected pending credentials, but the complete registration threat model still requires security review. Since ID-1 (#50), `auth.controller.ts` exposes them behind `AUTH_ENABLED` (development only) with enumeration-safe 202 responses, Redis rate limits that fail closed and a dev mailbox `EmailSender`; migration 0005 seeds `student`. See [the draft threat model](security/registration-threat-model.md). Raw tokens are solely for a future trusted delivery adapter; never return them in HTTP responses or logs. Duplicate-address and reissue responses must not reveal account existence or personal data. The 1–86,400 second lifetime and basic input bounds are implementation limits, not approved policy. Add reliable delivery, enumeration-resistant public flows, password recovery, sessions, role-policy approval, audit and rate limits before connecting clients. Production authentication remains disabled pending provider, jurisdiction and security-policy approval.
- `apps/api/src/features/identity/password-authentication.ts` checks a password for a verified, active identity; missing and invalid credentials use a dummy hash to avoid skipping the password work. Its internal `createSession` revalidates and locks the account, identity and credential in the same transaction that stores a hashed random refresh credential. Its 1–2,592,000 second lifetime is a safety bound, not approved policy. The returned raw refresh token is sensitive: never log it, and do not expose or accept it until secure transport, refresh rotation/replay handling, account-status checks, revocation, audit, rate limits, idempotency and security review are implemented. The separate `authenticate` method returns only an internal user ID; its recheck is not atomic with later operations and must not be used by itself to create a session or authorize a request. Public error mapping and timing analysis remain required.
- Build account-owned test generation, response persistence, server scoring and results after the identity and authorization prerequisites.
- Obtain reviewed, licensed NEET content and resolve the remaining launch and test-policy decisions before claiming the product is ready for real student use.

For local verification commands and environment prerequisites, see the [README](../README.md#test). API unit checks do not replace database, authorization, end-to-end or production-readiness evidence.

