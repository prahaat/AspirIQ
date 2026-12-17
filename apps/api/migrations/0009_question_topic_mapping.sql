-- Question draft API support (backlog CT-2, REQ-002 AC-2).
-- Seeds the author permission and role bundle; nothing is granted to users.
INSERT INTO permission (code, description)
VALUES ('question.author', 'Create and edit question drafts for an exam')
ON CONFLICT (code) DO NOTHING;

INSERT INTO role (code, description)
VALUES ('question_author', 'Authors question drafts (exam-scoped grants only)')
ON CONFLICT (code) DO NOTHING;

INSERT INTO role_permission (role_id, permission_id)
SELECT r.id, p.id FROM role r, permission p
WHERE r.code = 'question_author' AND p.code = 'question.author'
ON CONFLICT DO NOTHING;

-- Optional taxonomy mapping: a draft may point at one curriculum node.
ALTER TABLE question_version ADD COLUMN topic_node_id uuid REFERENCES exam_node(id);
CREATE INDEX question_version_topic_idx ON question_version (topic_node_id)
  WHERE topic_node_id IS NOT NULL;

-- The node must belong to a version of the question's own exam.
CREATE FUNCTION check_question_topic_exam() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  question_exam uuid;
  node_exam uuid;
BEGIN
  IF NEW.topic_node_id IS NULL THEN
    RETURN NEW;
  END IF;
  SELECT exam_id INTO question_exam FROM question WHERE id = NEW.question_id;
  SELECT v.exam_id INTO node_exam
  FROM exam_node n JOIN exam_version v ON v.id = n.exam_version_id
  WHERE n.id = NEW.topic_node_id;
  IF node_exam IS DISTINCT FROM question_exam THEN
    RAISE EXCEPTION 'question topic must belong to the question''s exam'
      USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER question_version_topic_exam
BEFORE INSERT OR UPDATE OF topic_node_id, question_id ON question_version
FOR EACH ROW EXECUTE FUNCTION check_question_topic_exam();
