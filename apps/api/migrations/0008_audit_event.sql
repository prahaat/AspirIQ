-- Append-only audit trail for privileged actions (backlog AZ-1, REQ-008 AC-3).
-- Rows are written by the application inside the same transaction as the
-- change they describe. They can never be updated or deleted.
CREATE TABLE audit_event (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  occurred_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  -- No foreign key: the trail must outlive account erasure.
  actor_user_id uuid,
  action text NOT NULL CHECK (action ~ '^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*){1,3}$'),
  resource_type text NOT NULL CHECK (resource_type ~ '^[a-z][a-z0-9_]{0,62}$'),
  resource_id uuid,
  scope_type text NOT NULL DEFAULT 'global' CHECK (scope_type IN ('global', 'exam')),
  scope_id uuid,
  request_id text CHECK (request_id IS NULL OR length(request_id) BETWEEN 1 AND 128),
  details_json jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (
    jsonb_typeof(details_json) = 'object' AND octet_length(details_json::text) <= 4096
  ),
  CHECK (
    (scope_type = 'global' AND scope_id IS NULL)
    OR (scope_type <> 'global' AND scope_id IS NOT NULL)
  )
);

CREATE INDEX audit_event_resource_idx
  ON audit_event (resource_type, resource_id, occurred_at);
CREATE INDEX audit_event_actor_idx ON audit_event (actor_user_id, occurred_at);
CREATE INDEX audit_event_scope_idx ON audit_event (scope_type, scope_id, occurred_at);

CREATE FUNCTION prevent_audit_event_change() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'audit events are append-only' USING ERRCODE = '23514';
END;
$$;

CREATE TRIGGER audit_event_append_only
BEFORE UPDATE OR DELETE ON audit_event
FOR EACH ROW EXECUTE FUNCTION prevent_audit_event_change();

CREATE TRIGGER audit_event_no_truncate
BEFORE TRUNCATE ON audit_event
FOR EACH STATEMENT EXECUTE FUNCTION prevent_audit_event_change();
