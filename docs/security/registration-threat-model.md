# Registration, Sign-in and Sessions: Threat Model (draft)

**Status:** Draft written with backlog ID-1 (#50) on 2026-12-12; sign-in rows (T11–T15) added with ID-2 (#52) and session rows (T16–T18) with ID-3 (#54) on 2026-12-13. **Needs security review (E0-1) before any real user uses it.** Production authentication stays disabled: startup refuses `AUTH_ENABLED=true` with `NODE_ENV=production`, and the endpoints answer 404 unless `AUTH_ENABLED=true`.

**Scope:** `POST /api/v1/auth/register`, `POST /api/v1/auth/verify-email`, `POST /api/v1/auth/login`, `GET /api/v1/auth/me`, `POST /api/v1/auth/refresh`, `POST /api/v1/auth/logout` and `/api/v1/me/sessions` (`apps/api/src/features/identity/auth.controller.ts`), the background flow in `public-registration.ts`, the rate limiter (`src/platform/rate-limiter.ts`) and the email port (`src/platform/email-sender.ts`).

## Assets

Account ownership (who controls an email's account), email addresses (personal data), verification tokens, password hashes, and API capacity (scrypt is CPU and memory heavy).

## Threats and mitigations

| # | Threat | Mitigation in this change | Residual risk / follow-up |
|---|---|---|---|
| T1 | **Account enumeration** through registration responses | `register` always returns `202 {"data":{"status":"accepted"}}` for a well-formed email. The account work runs after the response, so neither content nor timing depends on whether the address exists | Rate-limit responses (429) are per address, so an attacker can see their own limit; that reveals nothing about other accounts. Email side channel: an existing user gets no mail today (a "you already have an account" notice is a follow-up) |
| T2 | **Pre-hijacking** (attacker registers a victim's address first and sets a password) | Registration takes an email only. Name and password are chosen by whoever holds the emailed token, and verification replaces any credential on a pending account | Earlier challenges stay valid until expiry or activation (docs/api/v1.md §16.2). Review whether reissue should revoke them |
| T3 | **Token theft or guessing** | 32 random bytes (base64url, 43 chars); stored only as SHA-256; single use; expiry (`AUTH_VERIFICATION_TTL_SECONDS`, placeholder 3600 s, bounds 300–86,400); the link puts the token in the URL fragment so it is not sent to servers or written to access logs; request logs record only the route template | Dev mailbox files hold raw tokens: dev only, owner-readable (0600), refused in production |
| T4 | **Email bombing / spam relay** (many registrations for one victim) | Per-address limit (`AUTH_REGISTER_LIMIT_PER_EMAIL`, placeholder 3 per window) and per-IP limit (`AUTH_REGISTER_LIMIT_PER_IP`, placeholder 10) | Fixed windows allow a burst at a window boundary; IP limits are weak against botnets. Consider CAPTCHA or proof-of-work after E0-4 |
| T5 | **Resource exhaustion** via scrypt in `verify-email` (gap SG-3) | Per-IP limit (`AUTH_VERIFY_LIMIT_PER_IP`, placeholder 20) checked **before** any parsing or hashing; token format checked before the database; password length bounded (8 chars to 1,024 bytes) | No global concurrency cap on scrypt yet; add one with ID-2 (login) |
| T6 | **Rate limiter outage used to bypass limits** | Fails closed: if Redis is not configured, not ready or errors, both endpoints return 503 | An outage of Redis is an outage of registration (accepted) |
| T7 | **Spoofed client IP** | Uses Express `request.ip` from the socket; `trust proxy` is off, so `X-Forwarded-For` is ignored | Behind a load balancer every request would share one IP. Configure `trust proxy` for the real topology when hosting is chosen (E0-5) |
| T8 | **Personal data in logs or Redis** | Rate-limit keys are SHA-256 of the lower-cased identifier; logs carry no body, query or email; background failures log only the error class | Redis keys are still linkable by anyone who can hash a guessed address |
| T9 | **Mass assignment / unexpected input** | Bodies must be plain objects with exactly the allowed keys; anything else is `422 validation-error` with field names but no values | — |
| T10 | **Role escalation at activation** | Activation grants only the seeded `student` role (migration 0005) and refuses accounts with any other assignment | Role catalogue and admin grants come with AZ-2 |
| T11 | **Credential stuffing / password guessing** | Per-IP (`AUTH_LOGIN_LIMIT_PER_IP`, placeholder 20) and per-address (`AUTH_LOGIN_LIMIT_PER_EMAIL`, placeholder 5) limits per window; Redis failure fails closed | The per-address limit lets an attacker lock a known user out for one window (targeted denial of service). Review lockout policy and add breached-password checks under E0-4 |
| T12 | **Account enumeration through sign-in** | Wrong password, unknown, pending and disabled accounts all get the same `401 invalid-credentials` body; unknown accounts still do a dummy scrypt hash | Timing similarity is by design but not measured; add a timing test before production |
| T13 | **scrypt exhaustion through login** (SG-3) | `HashLimiter`: at most `AUTH_HASH_CONCURRENCY` (4) hashes at once and `AUTH_HASH_QUEUE` (16) waiting; beyond that 503. Rate limits run before any hashing | Per-process only; with several instances each has its own cap |
| T14 | **Access token theft or replay** | Opaque 32-byte tokens, only SHA-256 stored ([ADR 0006](../decisions/0006-opaque-access-tokens.md)); 15-minute placeholder lifetime capped at 1 hour and at the session; checked on every request against session revocation and user status; `Cache-Control: no-store` on the token response | Tokens are returned in the JSON body; the web client must move the refresh token to an `HttpOnly` cookie before launch. No refresh rotation or logout until ID-3 |
| T15 | **Actor spoofing** | The guard sets `request.actor` only from the database row; no endpoint accepts a user ID from input | Authorization beyond "signed in" (roles, scopes) comes with AZ-2/AZ-3 |
| T16 | **Stolen refresh token** | Rotation on every use; presenting a used token revokes every live token in the family and logs a warning; the family keeps one absolute expiry (placeholder 14 days), so stealing a token never extends a session | No grace period: a client that retries a refresh after a network error loses its session. No security-event store or alerting yet (AZ-1) |
| T17 | **Revoking or listing another user's sessions** | Queries are scoped by the actor's user ID from the token; another user's session ID answers the same 404 as an unknown one | — |
| T18 | **Refresh flooding** | Per-IP limit (`AUTH_REFRESH_LIMIT_PER_IP`, placeholder 60 per window); refresh does no password hashing | — |

## Placeholder policy values

All values are environment settings with safe bounds (`SETUP_GUIDE.md`). They are **not approved policy**; E0-4 must confirm or replace them: verification lifetime, password minimum length, rate-limit window and per-IP and per-address limits (registration, verification and login), access and session lifetimes, lockout policy, refresh reuse grace period, and the email provider.

## Before production

- E0-1 security review of this document and the code.
- E0-4 values and a real email provider adapter (with SPF/DKIM/DMARC).
- Hosting decision for client IP handling (`trust proxy`) and Redis availability.
- Decide on reissue revoking earlier challenges, and on notifying existing users.
