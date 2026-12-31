# AspirIQ Security Guide

The design-level security architecture is in [`docs/06-offline-and-operations.md` §27](docs/06-offline-and-operations.md#27-security-architecture) and the threat cases in [`docs/02-system-architecture-and-data.md` §7.5](docs/02-system-architecture-and-data.md#75-threat-cases-and-controls). Authorization is specified in [`docs/api/v1.md` §17](docs/api/v1.md#17-authorization-model) and data handling in [`docs/privacy.md`](docs/privacy.md). This guide covers the rules every contributor must follow and the controls that exist today.

**Risk tier:** proposed **High**. The product is intended to be internet-facing and will hold personal and learning data, possibly about minors, plus answer keys and privileged admin functions.

## 1. Non-negotiable rules

1. **Never commit secrets.** That includes credentials, tokens, keys and real `.env` files. `.env.example` holds local-only placeholders. Gitleaks scans the full history in CI.
2. **Never log or return** raw verification, reset or refresh tokens, passwords, password hashes, OTPs or answer keys. Store tokens only as hashes.
3. **Never trust client identity.** Actor IDs come only from server-side authentication. The internal services accept an `actorId` that must never come from request input.
4. **Authorize every resource access** by permission, scope and ownership, even for hard-to-guess UUIDs. Authorization never relies on a cache or search index.
5. **No production auth before approval:** startup fails when `NODE_ENV=production` and `AUTH_ENABLED=true`. Do not remove that guard without recorded approval of the provider, jurisdiction and security policy.
6. **No real data in development or tests.** Use synthetic data only.
7. **Enumeration resistance:** registration, login, reissue and reset responses must not reveal whether an account exists, in their content or their timing.
8. **Pin dependencies** with exact versions and lockfiles, pin Actions by SHA and images by digest, and do not add dependencies without a reason in the PR.

## 2. Controls in place

| Area | Control | Where |
|---|---|---|
| Password storage | scrypt N=32768, r=8, p=1, 16-byte salt, 64-byte key; timing-safe compare; 1–1,024-byte limit | `apps/api/src/features/identity/password.ts` |
| Login timing | Dummy-hash derivation for unknown accounts or malformed hashes | `verifyPasswordWithDummy` |
| Tokens | 32 random bytes; SHA-256 hash stored; raw value returned once to the caller | `email-verification.ts`, `password-authentication.ts` |
| Pre-hijack protection | Registration takes an email only; the verified token holder sets the name and password | `registration.ts`, `email-verification.ts` |
| Consistency | Row locks and in-transaction revalidation for activation, sessions and grants | `SYSTEM_DESIGN.md` §2 |
| Scoped authorization | `question.author` must be granted for the specific exam; global grants do not count | `question-author-access.ts` |
| Content integrity | Published exam versions and nodes immutable (DB triggers) | migration `0001` |
| Error hygiene | Fixed error messages; correlation IDs; 5xx logs record the exception type only, never its message or request data | `http-exception.filter.ts` |
| Registration abuse | Enumeration-safe `202` for any well-formed email with work done after the response; per-IP and per-address limits in Redis that fail closed (503); verify-email rate limited before scrypt | `auth.controller.ts`, `rate-limiter.ts`; [threat model](docs/security/registration-threat-model.md) |
| Sign-in | Same 401 for wrong password, unknown, pending and disabled accounts; dummy-hash timing; per-IP and per-address limits; scrypt concurrency cap with a short queue (503 beyond); opaque access tokens hashed on the session and revoked with it; `Cache-Control: no-store` on token responses | `auth.controller.ts`, `access-tokens.ts`, `hash-limiter.ts`; [ADR 0006](docs/decisions/0006-opaque-access-tokens.md) |
| Sessions | Refresh rotation on every use; reuse of a used refresh token revokes the whole family and logs a warning; fixed absolute session expiry; logout and own-session revocation scoped by user (others' IDs look unknown) | `sessions.ts`, `sessions.controller.ts` |
| Exam administration | `exam.configure` / `exam.publish` checked per request inside the change's transaction, from a global or exam-scoped grant; exams outside the caller's grants answer 404; strict bodies; config limited to registered capabilities (no code); 5,000-node cap per version; every change audited | `exam-catalog.ts`, `admin-exams.controller.ts`, `capabilities.ts` |
| Question authoring | Exam-scoped `question.author` only (global grants do not count), checked per request in the write's transaction; questions outside your grants answer 404; strict bounded bodies; answer key returned only on author routes, never in lists or audit details; topic mapping limited to the same exam by trigger | `admin-questions.controller.ts`, `question-drafts.ts`, migration `0009` |
| Question review and publication | Separate exam-scoped permissions for review, publish and retire; a reviewer cannot review a version they created, last edited or submitted; content and answer keys are frozen outside `draft` and published/retired versions are immutable by trigger; reviews are append-only; every step is audited without the review reason | `question-workflow.ts`, migration `0010` |
| Test generation | Students read only their own tests (others answer 404); test views never include answer keys; snapshots are append-only and may contain only published questions (triggers); idempotent retries cannot be replayed against another template; template changes need exam permissions and are audited | `test-generation.ts`, `tests.controller.ts`, migration `0011` |
| Attempts and answers | Owner only (others answer 404) with a database foreign key tying the attempt to the test's owner; the server clock sets and enforces the deadline (service and trigger); answers can only target questions in the test; responses are `Cache-Control: no-store`; idempotency keys cannot be replayed with different content | `attempts.ts`, `attempts.controller.ts`, migration `0012` |
| Scores and answer keys | Scoring runs only on the server from stored snapshots and keys; results are append-only; answer keys reach students only through `GET /attempts/{id}/review`, after submission and for the owner; result and review responses are `no-store`; submission is audited | `results.ts`, `scoring.ts`, migration `0013` |
| Audit trail | Append-only `audit_event` (update, delete and truncate blocked by trigger), written in the same transaction as the change with actor, action, resource, exam scope and correlation ID; details redacted (secret-looking keys, size caps) and limited to codes, versions and field names | `src/platform/audit.ts`, migration `0008` |
| Request logs | One JSON line per request with route template (no raw URL or query), status, duration and correlation ID; inbound `X-Request-Id` accepted only if it matches a safe pattern (no log injection) | `request-context.ts` |
| Local exposure | Compose ports bound to `127.0.0.1` | `compose.yaml` |
| Container | Non-root `node` user; production-only dependencies in runtime stage | `apps/api/Dockerfile` |
| Supply chain | Exact dependency versions and lockfiles; container images pinned by digest (`apps/api/Dockerfile`, `compose.yaml`); `npm audit --omit=dev` high gate; Actions SHA-pinned; Gitleaks with SHA-256-verified binary | `.github/` |
| Mobile at rest | SQLCipher database; 32-byte key in SecureStore (`WHEN_UNLOCKED_THIS_DEVICE_ONLY`); refuses to open on key/file mismatch | `apps/mobile/src/storage/*` |

## 3. Known gaps

The full list is under "Security gaps" in the [gap analysis](docs/takeover/06-gap-analysis.md#security-gaps). The most important are no authentication layer or rate limiting, no refresh rotation or revocation, no RLS or role separation, no audit log, no secret store or TLS design, no SAST or licence scanning, and undecided compliance obligations (jurisdiction, minors' consent, retention).

## 4. Security review triggers

Request a security review (Security Owner, currently unassigned) before merging any change that:

- adds or changes an authentication, session, password or token flow;
- adds an endpoint that reads or writes another user's data or admin data;
- changes permissions, roles, RLS policies or database roles;
- introduces an external provider (email, AI, push, storage) or sends data off-platform;
- changes how answer keys are stored or served;
- changes mobile encryption, key storage or backup behaviour.

## 5. Reporting a vulnerability

No public disclosure channel exists yet. Until a `SECURITY.md` with a contact is published, report privately to the Technical Owner (see [`docs/context.md`](docs/context.md#owners-and-obligations)) and do not open a public issue.
