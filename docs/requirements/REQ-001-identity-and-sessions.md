# REQ-001 — Identity and Sessions

**Status:** In progress — registration and email-verification endpoints for development (ID-1, #50; rate limited, dev mailbox), sign-in with opaque access tokens and `/auth/me` for development (ID-2, #52); refresh rotation with reuse detection, logout and own-session management for development (ID-3, #54); production email delivery, password reset and user flows remain pending
**Priority:** Must  
**Actor:** Student; provider-neutral email delivery adapter
**Reason:** Students need secure, recoverable access to their own exam preparation data.

## Acceptance

- **AC-1:** Given a student registers with an email, when they prove email ownership and choose their name and password, then the service activates one account with a securely hashed password and assigns only the approved default role. A password or profile set before ownership proof must not be activated.
- **AC-2:** Given invalid login or recovery details, when submitted, then authentication fails without exposing whether an account exists; reset tokens are single-use and expire under the approved policy.
- **AC-3:** Given a student has multiple active sessions, when they list or revoke sessions, then they can see/revoke only their own sessions and a revoked/rotated refresh credential cannot create a new session.

## Non-functional and data constraints

Permission: Identity proof is validated server-side; profile and session resources are owner-scoped.  
Tenant scope: User-owned account; administrator scope does not grant access to authentication secrets.  
Time: Password policy, reset/verification expiry, access-token lifetime, refresh lifetime, and rate limits require approval before production use.
Audit: Authentication failures, session creation/revocation, identity linking, and recovery are logged with minimized identifiers.  
Offline: Authentication requires connectivity; an existing session may be used only under the separately approved offline-pack policy.  
Data retained: Identity/contact and session fields are listed in `docs/privacy.md`; retention/deletion periods are unresolved.  
Accessibility: Sign-in, validation, failure, and recovery flows must work with keyboard, screen reader, and mobile assistive technology.  
Recovery: Password reset delivery uses a provider-neutral adapter. Refresh is rotated; replay revokes the token family; retries do not duplicate sessions.

Out of scope: Production authentication until the provider, jurisdictions, and security policy are explicitly approved; social login and account linking.
Open questions: Email provider and address policy, full registration pre-hijacking threat review, enumeration-resistant reissue, allowed jurisdictions, password policy, recovery/rate-limit policy, retention and exact lifetimes — Product/Security Owner unassigned; blocking production use.
Design: `../api/v1.md`; `../02-system-architecture-and-data.md`.  
Test map: `../testing/test-map.md`.

