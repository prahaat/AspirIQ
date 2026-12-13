-- Seeds the role that email verification grants (backlog ID-1, REQ-001 AC-1).
-- Idempotent so environments that created the role by hand keep their row.
INSERT INTO role (code, description)
VALUES ('student', 'Default role granted when a learner verifies their email')
ON CONFLICT (code) DO NOTHING;
