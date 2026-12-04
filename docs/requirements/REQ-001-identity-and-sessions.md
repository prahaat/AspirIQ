# REQ-001 — Identity and Sessions

**Status:** Proposed  
**Priority:** Must  
**Actor:** Student; identity/OTP provider  
**Reason:** Students need secure, recoverable access to their own exam preparation data.

## Acceptance

- **AC-1:** Given a student controls a verified email/mobile or completes a valid Google/Apple OAuth flow, when authentication succeeds, then the service creates or safely resolves one account, creates a device-bound session, and returns the documented credentials.
- **AC-2:** Given an invalid, expired, replayed, or rate-limited OTP/OAuth transaction, when it is submitted, then authentication fails without creating a session and the response does not reveal whether an account exists.
- **AC-3:** Given a student has multiple active sessions, when they list or revoke sessions, then they can see/revoke only their own sessions and a revoked/rotated refresh credential cannot create a new session.

## Non-functional and data constraints

Permission: Identity proof is validated server-side; profile and session resources are owner-scoped.  
Tenant scope: User-owned account; administrator scope does not grant access to authentication secrets.  
Time: OTP expiry, access-token lifetime, refresh lifetime, and rate limits must be set in the approved security design before implementation.  
Audit: Authentication failures, session creation/revocation, identity linking, and recovery are logged with minimized identifiers.  
Offline: Authentication requires connectivity; an existing session may be used only under the separately approved offline-pack policy.  
Data retained: Identity/contact and session fields are listed in `docs/privacy.md`; retention/deletion periods are unresolved.  
Accessibility: Sign-in, validation, failure, and recovery flows must work with keyboard, screen reader, and mobile assistive technology.  
Recovery: Refresh is rotated; replay revokes the token family; retries do not duplicate sessions.

Out of scope: Password login and account linking without verified proof of both identities.  
Open questions: OTP provider, allowed jurisdictions, recovery policy, retention and exact lifetimes — Product/Security Owner unassigned; blocking.  
Design: `../api/v1.md`; `../02-system-architecture-and-data.md`.  
Test map: `../testing/test-map.md`.

