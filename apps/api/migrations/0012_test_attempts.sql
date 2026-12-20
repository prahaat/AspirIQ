-- Test attempts and saved responses (backlog TS-2, REQ-003 AC-3).
-- PLACEHOLDER RULES until the Product Owner decides (REQ-003 open questions):
--   * one attempt per test (unique test_id);
--   * no pause: the deadline is fixed at start + the test's duration;
--   * saves are accepted up to 15 seconds after the deadline (network grace).
-- Change the grace in both this trigger and attempts.ts together.

ALTER TABLE test ADD CONSTRAINT test_id_user_unique UNIQUE (id, user_id);

CREATE TABLE attempt (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  test_id uuid NOT NULL,
  user_id uuid NOT NULL REFERENCES app_user(id),
  status text NOT NULL DEFAULT 'in_progress' CHECK (status IN ('in_progress')),
  started_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  deadline_at timestamptz NOT NULL,
  CONSTRAINT attempt_one_per_test UNIQUE (test_id),
  CONSTRAINT attempt_id_test_unique UNIQUE (id, test_id),
  CONSTRAINT attempt_owner_matches_test FOREIGN KEY (test_id, user_id)
    REFERENCES test(id, user_id),
  CONSTRAINT attempt_deadline_after_start CHECK (deadline_at > started_at)
);

CREATE INDEX attempt_user_started ON attempt (user_id, started_at DESC);

-- Attempts are never deleted and their timing never changes.
CREATE FUNCTION attempt_guard() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'attempts cannot be deleted' USING ERRCODE = '23514';
  END IF;
  IF NEW.test_id <> OLD.test_id OR NEW.user_id <> OLD.user_id
     OR NEW.started_at <> OLD.started_at OR NEW.deadline_at <> OLD.deadline_at THEN
    RAISE EXCEPTION 'attempt identity and timing cannot change'
      USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER attempt_guard
  BEFORE UPDATE OR DELETE ON attempt
  FOR EACH ROW EXECUTE FUNCTION attempt_guard();

CREATE TABLE attempt_response (
  attempt_id uuid NOT NULL,
  test_id uuid NOT NULL,
  question_version_id uuid NOT NULL,
  selected_option_id text CHECK (selected_option_id ~ '^[A-Za-z0-9_-]{1,16}$'),
  marked_for_review boolean NOT NULL DEFAULT false,
  revision integer NOT NULL CHECK (revision > 0),
  idempotency_key text NOT NULL CHECK (idempotency_key ~ '^[A-Za-z0-9_-]{8,128}$'),
  request_hash text NOT NULL CHECK (request_hash ~ '^[0-9a-f]{64}$'),
  saved_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (attempt_id, question_version_id),
  CONSTRAINT attempt_response_attempt FOREIGN KEY (attempt_id, test_id)
    REFERENCES attempt(id, test_id),
  CONSTRAINT attempt_response_item FOREIGN KEY (test_id, question_version_id)
    REFERENCES test_item(test_id, question_version_id)
);

-- Responses change only while the attempt is open, only forward, and are
-- never deleted.
CREATE FUNCTION attempt_response_guard() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  attempt_deadline timestamptz;
  attempt_status text;
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'responses cannot be deleted' USING ERRCODE = '23514';
  END IF;
  SELECT deadline_at, status INTO attempt_deadline, attempt_status
  FROM attempt WHERE id = NEW.attempt_id;
  IF attempt_status <> 'in_progress'
     OR clock_timestamp() > attempt_deadline + interval '15 seconds' THEN
    RAISE EXCEPTION 'the attempt is closed' USING ERRCODE = '23514';
  END IF;
  IF TG_OP = 'UPDATE' THEN
    IF NEW.attempt_id <> OLD.attempt_id
       OR NEW.question_version_id <> OLD.question_version_id
       OR NEW.revision <> OLD.revision + 1 THEN
      RAISE EXCEPTION 'responses move forward one revision at a time'
        USING ERRCODE = '23514';
    END IF;
  ELSIF NEW.revision <> 1 THEN
    RAISE EXCEPTION 'new responses start at revision 1' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER attempt_response_guard
  BEFORE INSERT OR UPDATE OR DELETE ON attempt_response
  FOR EACH ROW EXECUTE FUNCTION attempt_response_guard();
