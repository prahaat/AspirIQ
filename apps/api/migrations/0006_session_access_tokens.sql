-- Opaque, short-lived access tokens bound to a session (ADR 0006, backlog ID-2).
-- Only the SHA-256 hash is stored. Revoking the session revokes its access token.
ALTER TABLE auth_session
  ADD COLUMN access_hash text UNIQUE,
  ADD COLUMN access_expires_at timestamptz,
  ADD CONSTRAINT auth_session_access_pair
    CHECK ((access_hash IS NULL) = (access_expires_at IS NULL)),
  ADD CONSTRAINT auth_session_access_within_session
    CHECK (access_expires_at IS NULL OR access_expires_at <= expires_at);
