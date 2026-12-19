-- Test templates and generated test snapshots (backlog TS-1, REQ-003 AC-1/AC-2,
-- ADR 0003). Templates are exam configuration, so they use the exam
-- permissions (`exam.configure` to edit, `exam.publish` to publish).
-- A generated test is an immutable snapshot of published question versions.

CREATE TABLE test_template (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  exam_id uuid NOT NULL REFERENCES exam(id),
  code text NOT NULL CHECK (code ~ '^[A-Z][A-Z0-9_-]{1,63}$'),
  created_by uuid NOT NULL REFERENCES app_user(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT test_template_code_unique UNIQUE (exam_id, code)
);

CREATE TABLE test_template_version (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  template_id uuid NOT NULL REFERENCES test_template(id),
  version integer NOT NULL CHECK (version > 0),
  title text NOT NULL CHECK (length(trim(title)) BETWEEN 1 AND 200),
  mode text NOT NULL CHECK (mode IN ('full', 'subject')),
  duration_seconds integer NOT NULL CHECK (duration_seconds BETWEEN 60 AND 14400),
  marks_correct integer NOT NULL CHECK (marks_correct BETWEEN 1 AND 100),
  marks_incorrect integer NOT NULL CHECK (marks_incorrect BETWEEN 0 AND 100),
  sections_json jsonb NOT NULL CHECK (
    jsonb_typeof(sections_json) = 'array'
    AND jsonb_array_length(sections_json) BETWEEN 1 AND 10
  ),
  question_count integer NOT NULL CHECK (question_count BETWEEN 1 AND 300),
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'published')),
  updated_by uuid NOT NULL REFERENCES app_user(id),
  published_by uuid REFERENCES app_user(id),
  published_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT test_template_version_unique UNIQUE (template_id, version),
  CONSTRAINT test_template_version_published_fields CHECK (
    (status = 'published') = (published_at IS NOT NULL AND published_by IS NOT NULL)
  ),
  CONSTRAINT test_template_version_subject_mode CHECK (
    mode = 'full' OR jsonb_array_length(sections_json) = 1
  )
);

CREATE UNIQUE INDEX test_template_version_one_draft
  ON test_template_version (template_id) WHERE status = 'draft';

-- Published template versions never change and are never deleted.
CREATE FUNCTION test_template_version_immutable() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF OLD.status = 'published' THEN
      RAISE EXCEPTION 'published test template versions cannot be deleted'
        USING ERRCODE = '23514';
    END IF;
    RETURN OLD;
  END IF;
  IF OLD.status = 'published' THEN
    RAISE EXCEPTION 'published test template versions are immutable'
      USING ERRCODE = '23514';
  END IF;
  IF NEW.template_id <> OLD.template_id OR NEW.version <> OLD.version THEN
    RAISE EXCEPTION 'test template version identity cannot change'
      USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER test_template_version_immutable
  BEFORE UPDATE OR DELETE ON test_template_version
  FOR EACH ROW EXECUTE FUNCTION test_template_version_immutable();

CREATE TABLE test (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES app_user(id),
  exam_id uuid NOT NULL REFERENCES exam(id),
  exam_version_id uuid NOT NULL REFERENCES exam_version(id),
  template_version_id uuid NOT NULL REFERENCES test_template_version(id),
  idempotency_key text CHECK (idempotency_key ~ '^[A-Za-z0-9_-]{8,128}$'),
  selection_version text NOT NULL,
  seed text NOT NULL CHECK (seed ~ '^[0-9a-f]{32}$'),
  question_count integer NOT NULL CHECK (question_count BETWEEN 1 AND 300),
  duration_seconds integer NOT NULL CHECK (duration_seconds BETWEEN 60 AND 14400),
  snapshot_hash text NOT NULL CHECK (snapshot_hash ~ '^[0-9a-f]{64}$'),
  generated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  CONSTRAINT test_idempotency_unique UNIQUE (user_id, idempotency_key)
);

CREATE INDEX test_user_generated ON test (user_id, generated_at DESC);

CREATE TABLE test_item (
  test_id uuid NOT NULL REFERENCES test(id),
  position integer NOT NULL CHECK (position BETWEEN 1 AND 300),
  question_version_id uuid NOT NULL REFERENCES question_version(id),
  section_code text NOT NULL CHECK (length(section_code) BETWEEN 1 AND 64),
  marks integer NOT NULL CHECK (marks BETWEEN 1 AND 100),
  negative_marks integer NOT NULL CHECK (negative_marks BETWEEN 0 AND 100),
  PRIMARY KEY (test_id, position),
  CONSTRAINT test_item_question_once UNIQUE (test_id, question_version_id)
);

CREATE INDEX test_item_question_version ON test_item (question_version_id);

-- Only published question versions can be put into a test.
CREATE FUNCTION test_item_published_only() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM question_version
    WHERE id = NEW.question_version_id AND status = 'published'
  ) THEN
    RAISE EXCEPTION 'tests may only contain published question versions'
      USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER test_item_published_only
  BEFORE INSERT ON test_item
  FOR EACH ROW EXECUTE FUNCTION test_item_published_only();

-- Generated tests are snapshots: never updated or deleted.
CREATE FUNCTION test_snapshot_append_only() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'generated tests are immutable' USING ERRCODE = '23514';
END;
$$;

CREATE TRIGGER test_append_only
  BEFORE UPDATE OR DELETE ON test
  FOR EACH ROW EXECUTE FUNCTION test_snapshot_append_only();

CREATE TRIGGER test_item_append_only
  BEFORE UPDATE OR DELETE ON test_item
  FOR EACH ROW EXECUTE FUNCTION test_snapshot_append_only();

CREATE TRIGGER test_truncate_blocked
  BEFORE TRUNCATE ON test
  FOR EACH STATEMENT EXECUTE FUNCTION test_snapshot_append_only();

CREATE TRIGGER test_item_truncate_blocked
  BEFORE TRUNCATE ON test_item
  FOR EACH STATEMENT EXECUTE FUNCTION test_snapshot_append_only();
