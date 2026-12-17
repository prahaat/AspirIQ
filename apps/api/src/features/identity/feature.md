# Feature: Identity

**Requirements:** [REQ-001 Identity and sessions](../../../../../docs/requirements/REQ-001-identity-and-sessions.md), part of [REQ-008](../../../../../docs/requirements/REQ-008-security-authorization-and-audit.md)
**Status:** Registration, verification, sign-in and `/auth/me` exist behind `AUTH_ENABLED` (development only, ID-1 and ID-2). Refresh rotation, logout and session management exist too (ID-3). Production authentication is disabled by `auth-config.ts`.
**Contract:** planned endpoints in [`docs/api/v1.md` §15.2 and §16](../../../../../docs/api/v1.md#16-authentication-flow)

**Wiring:** `IdentityModule` (`identity.module.ts`) registers the services as Nest providers built from the shared `Database.pool` (TD-2).

## Public surface (today)

| Export                                                      | File                         | Purpose                                                                                               |
| ----------------------------------------------------------- | ---------------------------- | ----------------------------------------------------------------------------------------------------- |
| `Registration.createPending(input, lifetime)`               | `registration.ts`            | Email-only pending account plus verification challenge                                                |
| `EmailVerification.issue / reissue / verify`                | `email-verification.ts`      | Single-use hashed challenges; the token holder sets name and password; activates and grants `student` |
| `PasswordAuthentication.authenticate / createSession`       | `password-authentication.ts` | Password check with dummy-hash timing; atomic session creation with a hashed refresh token            |
| `hashPassword`, `verifyPassword`, `verifyPasswordWithDummy` | `password.ts`                | scrypt hashing                                                                                        |
| `assertProductionAuthDisabled`                              | `auth-config.ts`             | Startup guard                                                                                         |
| `normalizeEmail`, `normalizeDisplayName`                    | `identity-input.ts`          | Pure input rules                                                                                      |

HTTP (behind `AUTH_ENABLED`): `POST /auth/register`, `POST /auth/verify-email`, `POST /auth/login`, `GET /auth/me`, `POST /auth/refresh` and `POST /auth/logout` in `auth.controller.ts`; `GET /me/sessions` and `DELETE /me/sessions/{id}` in `sessions.controller.ts` (`sessions.ts`); `AccessTokenGuard` and `AccessTokens` resolve bearer tokens (ADR 0006); `PublicRegistration` (`public-registration.ts`) runs the registration work after the response. Threat model: [`docs/security/registration-threat-model.md`](../../../../../docs/security/registration-threat-model.md).

## Rules

- Registration accepts an email only; credentials are chosen after ownership proof.
- Tokens are 32 random bytes; only SHA-256 hashes are stored; raw tokens go only to a trusted delivery adapter or secure client storage.
- Lifetimes are bounded (verification 1–86,400 s; session 1–2,592,000 s). These are safety bounds, not approved policy.
- Never accept a user or actor ID from request input.
- Granting the `student` role at verification writes a `user.role.granted` audit row in the same transaction (AZ-1).

## Data

`app_user`, `user_identity`, `password_credential`, `auth_session`, `role`, `user_role`, `email_verification_challenge`. See [`DATABASE_DESIGN.md`](../../../../../DATABASE_DESIGN.md#32-identity-and-rbac-0002_identity_passwordsql).

## Tests

- Unit: `test/auth.test.mjs`, `test/sign-in.test.mjs`, `test/sessions.test.mjs`, `test/identity.test.mjs`, `test/registration.test.mjs`, `test/email-verification.test.mjs`, `test/password-authentication.test.mjs`, `test/session-creation.test.mjs`
- Database: `test-db/auth-registration.test.mjs`, `test-db/sign-in.test.mjs`, `test-db/sessions.test.mjs`, `test-db/identity-foundation.test.mjs`, `test-db/email-verification.test.mjs`
- Traceability: [`docs/testing/test-map.md`](../../../../../docs/testing/test-map.md) (REQ-001 rows)

## Open work

Backlog ID-1 to ID-4 and AZ-1 to AZ-3 in [`BACKLOG.md`](../../../../../BACKLOG.md): endpoints, email delivery, rate limits, refresh rotation and revocation, password reset, audit, role seeding.
