# Privacy and Sensitive-Data Inventory

**Status:** Proposed inventory only. No production data is present in this workspace. The privacy owner, jurisdiction, legal basis, retention periods, and deletion duties have not been assigned or approved; real-user launch is blocked until they are.

| Data | Purpose | Access | Storage/copies | Retention and deletion |
|---|---|---|---|---|
| Email/mobile and provider identity subject | Account verification and sign-in | Identity service; narrowly scoped support | PostgreSQL; OTP provider receives address/number | Pending approved policy; delete/anonymize on approved request subject to legal duties |
| Email-verification challenge | Confirm ownership of a pending password identity | Identity service only; future approved delivery adapter receives the raw token and address | PostgreSQL stores the address snapshot and token hash, not the raw token | Challenge expiry is enforced; retention, cleanup, backups and deletion remain unapproved and unimplemented |
| Session/refresh-token verifier and device metadata | Authenticate/revoke sessions and detect abuse | Identity service only | PostgreSQL; client refresh token only in secure platform storage | Expiry/revocation policy to be approved; server stores hash, never raw refresh token |
| Student test responses, scores, timing and bookmarks | Test delivery, review, learning insights | Student owner; narrowly scoped service/admin access | PostgreSQL, derived analytics, backups, encrypted mobile offline store | Pending approved policy; offline copy revoked/wiped by expiry/revocation policy |
| Question text, answer keys, explanations and licensed references | Exam content and scoring | Authors/reviewers by exam scope; scoring service for server-managed keys; device owner in standalone practice | PostgreSQL, private object storage, search projection (no answer keys), encrypted standalone device store and optional user-selected encrypted cloud backup | Content licence and audit retention pending; never log answer keys; standalone keys cannot be hidden from the device owner |
| Tutor prompt context/output and model metadata | Provide requested explanation | Student owner and tutor service; approved provider only | Minimize persistent copies; provider-specific retention not selected | No provider use until provider, allowed fields, retention, and ADR are approved |
| Security/audit events | Investigate access and privileged changes | Restricted operators/security owner | Append-only audit store (`audit_event`, built in AZ-1) and backups | Retention must be an explicit number of days; owner/policy pending |

### Required safeguards

- Do not put credentials, OTPs, raw tokens, answer keys, student response content, or unnecessary personal data in logs, metrics, notifications, analytics events, or pipeline artifacts.
- Track derived copies in Redis, OpenSearch, object storage, offline packs, events, provider systems, and backups; define deletion/anonymization propagation and legally required retention.
- Use synthetic development/test data. Never copy production records to laptops or commit them.
- Obtain privacy/security review and provider/contract approval before sending personal data to an external AI, analytics, notification, or identity provider.

