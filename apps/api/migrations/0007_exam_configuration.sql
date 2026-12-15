-- Exam configuration (backlog CT-1, REQ-002 AC-1).
-- Seeds the exam permissions and two role bundles from docs/api/v1.md §17.1.
-- Nothing is granted to any user here: grants stay manual until AZ-2.
INSERT INTO permission (code, description) VALUES
  ('exam.configure', 'Create exams and edit draft exam versions and curricula'),
  ('exam.publish', 'Publish a draft exam version, making it immutable')
ON CONFLICT (code) DO NOTHING;

INSERT INTO role (code, description) VALUES
  ('exam_administrator', 'Configures exams and draft curricula (global or exam-scoped)'),
  ('exam_publisher', 'Publishes exam versions (global or exam-scoped)')
ON CONFLICT (code) DO NOTHING;

INSERT INTO role_permission (role_id, permission_id)
SELECT r.id, p.id
FROM role r JOIN permission p ON (r.code, p.code) IN (
  ('exam_administrator', 'exam.configure'),
  ('exam_publisher', 'exam.publish')
)
ON CONFLICT DO NOTHING;

-- At most one draft version per exam, so editors never fork a curriculum.
CREATE UNIQUE INDEX exam_version_one_draft
  ON exam_version (exam_id)
  WHERE status = 'draft';
