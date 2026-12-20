-- Submission and scoring (backlog TS-3, REQ-003 AC-4, REQ-008 AC-4).
-- An attempt is scored exactly once from the stored test snapshot and
-- answer keys. Results never change; a future recalculation must be a new,
-- audited record (ADR 0003).
-- PLACEHOLDER RULES until the Product Owner decides (REQ-003 open questions):
--   * accuracy is a whole percent, rounded half up (matches the web preview);
--   * an expired attempt is submitted with reason 'expired' when the student
--     submits or opens the result;
--   * answers and keys can be reviewed as soon as the attempt is submitted.

ALTER TABLE attempt DROP CONSTRAINT attempt_status_check;
ALTER TABLE attempt
  ADD CONSTRAINT attempt_status_check CHECK (status IN ('in_progress', 'submitted')),
  ADD COLUMN submitted_at timestamptz,
  ADD COLUMN submit_reason text CHECK (submit_reason IN ('student', 'expired')),
  ADD CONSTRAINT attempt_submitted_fields CHECK (
    (status = 'submitted') = (submitted_at IS NOT NULL AND submit_reason IS NOT NULL)
  );

CREATE OR REPLACE FUNCTION attempt_guard() RETURNS trigger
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
  IF OLD.status = 'submitted' THEN
    RAISE EXCEPTION 'submitted attempts are final' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TABLE attempt_result (
  attempt_id uuid PRIMARY KEY REFERENCES attempt(id),
  scoring_version text NOT NULL,
  score integer NOT NULL,
  max_score integer NOT NULL CHECK (max_score > 0),
  correct_count integer NOT NULL CHECK (correct_count >= 0),
  incorrect_count integer NOT NULL CHECK (incorrect_count >= 0),
  skipped_count integer NOT NULL CHECK (skipped_count >= 0),
  accuracy_percent integer CHECK (accuracy_percent BETWEEN 0 AND 100),
  time_taken_seconds integer NOT NULL CHECK (time_taken_seconds >= 0),
  sections_json jsonb NOT NULL CHECK (jsonb_typeof(sections_json) = 'array'),
  scored_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  CONSTRAINT attempt_result_score_range CHECK (score <= max_score)
);

CREATE TABLE attempt_item_score (
  attempt_id uuid NOT NULL REFERENCES attempt_result(attempt_id),
  position integer NOT NULL CHECK (position BETWEEN 1 AND 300),
  question_version_id uuid NOT NULL REFERENCES question_version(id),
  selected_option_id text,
  outcome text NOT NULL CHECK (outcome IN ('correct', 'incorrect', 'skipped')),
  awarded integer NOT NULL,
  PRIMARY KEY (attempt_id, position)
);

-- Results are written once, in the submit transaction, and never change.
CREATE FUNCTION attempt_result_append_only() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'scored results are immutable' USING ERRCODE = '23514';
END;
$$;

CREATE TRIGGER attempt_result_append_only
  BEFORE UPDATE OR DELETE ON attempt_result
  FOR EACH ROW EXECUTE FUNCTION attempt_result_append_only();

CREATE TRIGGER attempt_item_score_append_only
  BEFORE UPDATE OR DELETE ON attempt_item_score
  FOR EACH ROW EXECUTE FUNCTION attempt_result_append_only();

CREATE TRIGGER attempt_result_truncate_blocked
  BEFORE TRUNCATE ON attempt_result
  FOR EACH STATEMENT EXECUTE FUNCTION attempt_result_append_only();

CREATE TRIGGER attempt_item_score_truncate_blocked
  BEFORE TRUNCATE ON attempt_item_score
  FOR EACH STATEMENT EXECUTE FUNCTION attempt_result_append_only();
