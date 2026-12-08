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
| NestJS REST API and workers | Liveness, PostgreSQL readiness, and OpenAPI foundation exist; workers and product APIs are not implemented |
| Expo/React Native mobile application | Early preview shell only; exam, storage, sync and account features are not implemented |
| PostgreSQL | Exam catalog and identity/RBAC migrations, isolated integration tests, and a bounded runtime readiness probe exist; catalog persistence, authorized publishing, and production environment remain unimplemented |
| Redis, private S3-compatible storage, OpenSearch | Planned; exact managed services and environments not selected |
| OAuth, email/SMS OTP, push, AI providers | Planned adapters; providers and data-processing terms not selected |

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

