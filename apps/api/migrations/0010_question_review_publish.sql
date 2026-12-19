-- Question review and publication (backlog CT-3, REQ-002 AC-4).
-- Lifecycle: draft -> in_review -> approved -> published -> retired, with
-- in_review/approved able to return to draft. Only drafts can change content.

INSERT INTO permission (code, description) VALUES
  ('question.review', 'Approve or reject submitted question versions'),
  ('question.publish', 'Publish approved question versions'),
  ('question.retire', 'Retire published question versions')
ON CONFLICT (code) DO NOTHING;

INSERT INTO role (code, description) VALUES
  ('question_reviewer', 'Reviews question versions (exam-scoped grants only)'),
  ('question_publisher', 'Publishes and retires question versions (exam-scoped grants only)')
ON CONFLICT (code) DO NOTHING;

INSERT INTO role_permission (role_id, permission_id)
SELECT r.id, p.id
FROM role r JOIN permission p ON (r.code, p.code) IN (
  ('question_reviewer', 'question.review'),
  ('question_publisher', 'question.publish'),
  ('question_publisher', 'question.retire')
)
ON CONFLICT DO NOTHING;

ALTER TABLE question_version DROP CONSTRAINT question_version_status_check;
ALTER TABLE question_version
  ADD CONSTRAINT question_version_status_check
    CHECK (status IN ('draft', 'in_review', 'approved', 'published', 'retired')),
  ADD COLUMN updated_by uuid REFERENCES app_user(id),
  ADD COLUMN submitted_by uuid REFERENCES app_user(id),
  ADD COLUMN submitted_at timestamptz,
  ADD COLUMN published_by uuid REFERENCES app_user(id),
  ADD COLUMN published_at timestamptz,
  ADD COLUMN retired_at timestamptz,
  ADD CONSTRAINT question_version_published_fields CHECK (
    (status IN ('published', 'retired')) = (published_at IS NOT NULL AND published_by IS NOT NULL)
  ),
  ADD CONSTRAINT question_version_retired_fields CHECK (
    (status = 'retired') = (retired_at IS NOT NULL)
  );

-- At most one live published version per question.
CREATE UNIQUE INDEX question_version_one_published
  ON question_version (question_id) WHERE status = 'published';

-- Every review decision is kept, including rejections.
CREATE TABLE question_review (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  question_version_id uuid NOT NULL REFERENCES question_version(id),
  revision integer NOT NULL CHECK (revision > 0),
  reviewer_id uuid NOT NULL REFERENCES app_user(id),
  decision text NOT NULL CHECK (decision IN ('approved', 'rejected')),
  reason text NOT NULL CHECK (length(trim(reason)) BETWEEN 1 AND 2000),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE INDEX question_review_version_idx
  ON question_review (question_version_id, created_at);

CREATE FUNCTION enforce_question_version_lifecycle() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF OLD.status <> 'draft' THEN
      RAISE EXCEPTION 'only draft question versions can be deleted'
        USING ERRCODE = '23514';
    END IF;
    RETURN OLD;
  END IF;
  IF TG_OP = 'INSERT' THEN
    IF NEW.status <> 'draft' THEN
      RAISE EXCEPTION 'question versions start as drafts' USING ERRCODE = '23514';
    END IF;
    RETURN NEW;
  END IF;
  IF OLD.status <> 'draft' AND (
    NEW.stem IS DISTINCT FROM OLD.stem
    OR NEW.options_json IS DISTINCT FROM OLD.options_json
    OR NEW.topic_node_id IS DISTINCT FROM OLD.topic_node_id
    OR NEW.revision IS DISTINCT FROM OLD.revision
    OR NEW.type_id IS DISTINCT FROM OLD.type_id
    OR NEW.question_id IS DISTINCT FROM OLD.question_id
    OR NEW.version IS DISTINCT FROM OLD.version
  ) THEN
    RAISE EXCEPTION 'only draft question versions can change content'
      USING ERRCODE = '23514';
  END IF;
  IF NEW.status IS DISTINCT FROM OLD.status AND NOT (
    (OLD.status, NEW.status) IN (
      ('draft', 'in_review'), ('in_review', 'draft'), ('in_review', 'approved'),
      ('approved', 'draft'), ('approved', 'published'), ('published', 'retired')
    )
  ) THEN
    RAISE EXCEPTION 'invalid question status change % -> %', OLD.status, NEW.status
      USING ERRCODE = '23514';
  END IF;
  IF OLD.status IN ('published', 'retired') AND (
    NEW.published_at IS DISTINCT FROM OLD.published_at
    OR NEW.published_by IS DISTINCT FROM OLD.published_by
    OR NEW.created_by IS DISTINCT FROM OLD.created_by
  ) THEN
    RAISE EXCEPTION 'published question versions are immutable'
      USING ERRCODE = '23514';
  END IF;
  IF OLD.status = 'retired' THEN
    RAISE EXCEPTION 'retired question versions are immutable'
      USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER question_version_lifecycle
BEFORE INSERT OR UPDATE OR DELETE ON question_version
FOR EACH ROW EXECUTE FUNCTION enforce_question_version_lifecycle();

CREATE FUNCTION enforce_question_answer_key_draft() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  target uuid;
  version_status text;
BEGIN
  IF TG_OP = 'DELETE' THEN
    target := OLD.question_version_id;
  ELSE
    target := NEW.question_version_id;
  END IF;
  IF TG_OP = 'UPDATE' AND NEW.question_version_id IS DISTINCT FROM OLD.question_version_id THEN
    RAISE EXCEPTION 'answer keys cannot move between versions' USING ERRCODE = '23514';
  END IF;
  SELECT status INTO version_status FROM question_version WHERE id = target FOR SHARE;
  IF version_status IS DISTINCT FROM 'draft' THEN
    RAISE EXCEPTION 'only draft answer keys can change' USING ERRCODE = '23514';
  END IF;
  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER question_answer_key_draft_only
BEFORE INSERT OR UPDATE OR DELETE ON question_answer_key
FOR EACH ROW EXECUTE FUNCTION enforce_question_answer_key_draft();

-- Reviews are a permanent record.
CREATE FUNCTION prevent_question_review_change() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'question reviews are append-only' USING ERRCODE = '23514';
END;
$$;

CREATE TRIGGER question_review_append_only
BEFORE UPDATE OR DELETE ON question_review
FOR EACH ROW EXECUTE FUNCTION prevent_question_review_change();
