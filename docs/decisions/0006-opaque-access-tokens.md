# ADR 0006 — Opaque Access Tokens Bound to Sessions

**ID:** 0006  
**Status:** Proposed  
**Date:** 2026-12-13  
**Owner:** Unassigned; Technical Owner and Security Owner must accept  
**Links:** backlog ID-2 in [`BACKLOG.md`](../../BACKLOG.md), [API v1 §16.3](../api/v1.md#163-session-and-production-policy), [registration and sign-in threat model](../security/registration-threat-model.md)

## Context

Sign-in (ID-2) needs a credential that clients send on each request so the API can resolve the acting user server-side. The `auth_session` table already holds hashed, revocable refresh credentials. There is no secret store or key-rotation design yet (gap SG-9), and immediate revocation matters for a product with minors' data.

## Alternatives considered

- **Signed JWT access tokens** (stateless). No database lookup per request and widely supported. But it needs a signing key with storage and rotation (not designed), and revocation only takes effect when the token expires unless a deny-list is added.
- **Opaque random access tokens stored as a hash on the session row.** One indexed lookup per request. Revoking the session revokes the token at once. No signing key to manage.
- **Session cookies only.** Simple for the web, but awkward for the mobile app.

## Decision

Use opaque access tokens: 32 random bytes (base64url), sent as `Authorization: Bearer <token>`. Only the SHA-256 hash is stored, in `auth_session.access_hash`, with `access_expires_at` (migration 0006). The access lifetime is short (placeholder 15 minutes, `AUTH_ACCESS_TOKEN_TTL_SECONDS`, maximum 1 hour) and cannot outlive the session. A request is authenticated only if the session is unrevoked and unexpired and the user is active and verified. Refresh rotation (ID-3) issues a new access token with each new session row in the family.

## Consequences

- Every authenticated request costs one indexed query. At expected early scale this is negligible. Revisit (cache, or move to JWT with a key-management design) if load tests show otherwise.
- Revocation is immediate, including when an account is disabled.
- Web clients should keep the refresh token in a `Secure`, `HttpOnly`, `SameSite` cookie set by the API or a backend-for-frontend. Today login returns both tokens in the body because no web sign-in exists yet; the cookie transport is part of the web auth work. Mobile stores tokens in SecureStore.
- No signing key is introduced, so SG-9 does not block development sign-in.
