CREATE TABLE question (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  exam_id uuid NOT NULL REFERENCES exam(id),
  stable_code text NOT NULL CHECK (length(trim(stable_code)) > 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT question_exam_code_unique UNIQUE (exam_id, stable_code)
);

CREATE TABLE question_version (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  question_id uuid NOT NULL REFERENCES question(id),
  version integer NOT NULL CHECK (version > 0),
  revision integer NOT NULL DEFAULT 1 CHECK (revision > 0),
  type_id text NOT NULL CHECK (type_id = 'single-choice'),
  status text NOT NULL DEFAULT 'draft' CHECK (status = 'draft'),
  stem text NOT NULL CHECK (length(trim(stem)) > 0),
  options_json jsonb NOT NULL CHECK (jsonb_typeof(options_json) = 'array'),
  created_by uuid NOT NULL REFERENCES app_user(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT question_version_number_unique UNIQUE (question_id, version)
);

CREATE TABLE question_answer_key (
  question_version_id uuid PRIMARY KEY REFERENCES question_version(id),
  answer_json jsonb NOT NULL CHECK (jsonb_typeof(answer_json) = 'object')
);

CREATE INDEX question_version_author_idx ON question_version (created_by);
