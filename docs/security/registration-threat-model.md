# Registration and Email Verification: Threat Model (draft)

**Status:** Draft written with backlog ID-1 (#50) on 2026-12-12. **Needs security review (E0-1) before any real user uses it.** Production authentication stays disabled: startup refuses `AUTH_ENABLED=true` with `NODE_ENV=production`, and the endpoints answer 404 unless `AUTH_ENABLED=true`.

**Scope:** `POST /api/v1/auth/register` and `POST /api/v1/auth/verify-email` (`apps/api/src/features/identity/auth.controller.ts`), the background flow in `public-registration.ts`, the rate limiter (`src/platform/rate-limiter.ts`) and the email port (`src/platform/email-sender.ts`).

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

## Placeholder policy values

All values are environment settings with safe bounds (`SETUP_GUIDE.md`). They are **not approved policy**; E0-4 must confirm or replace them: verification lifetime, password minimum length, rate-limit window and per-IP and per-address limits, and the email provider.

## Before production

- E0-1 security review of this document and the code.
- E0-4 values and a real email provider adapter (with SPF/DKIM/DMARC).
- Hosting decision for client IP handling (`trust proxy`) and Redis availability.
- Decide on reissue revoking earlier challenges, and on notifying existing users.
