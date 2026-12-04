CREATE TABLE exam (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code text NOT NULL UNIQUE CHECK (code ~ '^[A-Z][A-Z0-9_-]{1,63}$'),
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'active', 'retired')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE exam_version (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  exam_id uuid NOT NULL REFERENCES exam(id),
  version integer NOT NULL CHECK (version > 0),
  title text NOT NULL CHECK (length(trim(title)) > 0),
  locale text NOT NULL CHECK (length(trim(locale)) > 0),
  config_json jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(config_json) = 'object'),
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'published')),
  published_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT exam_version_number_unique UNIQUE (exam_id, version),
  CONSTRAINT exam_version_published_time CHECK (
    (status = 'draft' AND published_at IS NULL)
    OR (status = 'published' AND published_at IS NOT NULL)
  )
);

CREATE TABLE exam_node (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  exam_version_id uuid NOT NULL REFERENCES exam_version(id),
  parent_id uuid,
  node_type text NOT NULL CHECK (length(trim(node_type)) > 0),
  code text NOT NULL CHECK (length(trim(code)) > 0),
  name text NOT NULL CHECK (length(trim(name)) > 0),
  sort_order integer NOT NULL DEFAULT 0 CHECK (sort_order >= 0),
  metadata_json jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(metadata_json) = 'object'),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT exam_node_version_id_unique UNIQUE (exam_version_id, id),
  CONSTRAINT exam_node_code_unique UNIQUE (exam_version_id, code),
  CONSTRAINT exam_node_parent_same_version FOREIGN KEY (exam_version_id, parent_id)
    REFERENCES exam_node(exam_version_id, id),
  CONSTRAINT exam_node_not_own_parent CHECK (parent_id IS DISTINCT FROM id)
);

CREATE INDEX exam_node_parent_idx ON exam_node (exam_version_id, parent_id);

CREATE FUNCTION prevent_published_exam_version_change() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF OLD.status = 'published' THEN
    RAISE EXCEPTION 'published exam versions are immutable' USING ERRCODE = '23514';
  END IF;
  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER exam_version_immutable
BEFORE UPDATE OR DELETE ON exam_version
FOR EACH ROW EXECUTE FUNCTION prevent_published_exam_version_change();

CREATE FUNCTION prevent_published_exam_node_change() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  target_version uuid;
  version_status text;
BEGIN
  IF TG_OP = 'UPDATE' AND NEW.exam_version_id IS DISTINCT FROM OLD.exam_version_id THEN
    RAISE EXCEPTION 'exam nodes cannot move between versions' USING ERRCODE = '23514';
  END IF;
  IF TG_OP = 'DELETE' THEN
    target_version := OLD.exam_version_id;
  ELSE
    target_version := NEW.exam_version_id;
  END IF;
  SELECT status INTO version_status FROM exam_version WHERE id = target_version FOR SHARE;
  IF version_status = 'published' THEN
    RAISE EXCEPTION 'published exam nodes are immutable' USING ERRCODE = '23514';
  END IF;
  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER exam_node_immutable
BEFORE INSERT OR UPDATE OR DELETE ON exam_node
FOR EACH ROW EXECUTE FUNCTION prevent_published_exam_node_change();
