# Domain Event Contracts

**Status:** Contract conventions only. No event broker or consumer is configured yet.

Any event introduced by an implementation is versioned here before a producer/consumer ships. The envelope contains `eventId`, `eventName`, `schemaVersion`, `occurredAt` (UTC), `producer`, `correlationId`, and a minimized business `payload`.

## Delivery and compatibility rules

- The owning feature alone publishes its event name. Events represent immutable facts; corrections use a new event ID.
- The database write and outbox record commit atomically. Relay retries are bounded/observable; poison messages go to an owned dead-letter path.
- Consumers deduplicate by event ID and guard against out-of-order aggregate versions. Broker “exactly once” is not treated as an exactly-once business effect.
- Unknown schema versions or invalid payloads are visible and not acknowledged-and-dropped.
- Contracts state retention, ordering, compatibility/deprecation, and payload minimization. Events never contain credentials, OTPs, raw tokens, answer keys, or unnecessary student response text.

## Proposed event names

`UserRegistered`, `SessionRevoked`, `ExamPublished`, `QuestionPublished`, `QuestionRetired`, `TestGenerated`, `AttemptSubmitted`, `AttemptScored`, and `TutorExplanationRequested`.

These names are proposals only; each requires an owner, schema, privacy review, consumer, idempotency key, out-of-order policy, retry/dead-letter owner, retention period, and tests before implementation.

