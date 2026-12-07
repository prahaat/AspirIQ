CREATE TABLE app_user (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  status text NOT NULL DEFAULT 'pending_verification'
    CHECK (status IN ('pending_verification', 'active', 'disabled')),
  display_name text NOT NULL CHECK (length(trim(display_name)) > 0),
  locale text,
  timezone text,
  email_verified_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE user_identity (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES app_user(id),
  provider text NOT NULL CHECK (provider IN ('password', 'google', 'apple')),
  provider_subject text NOT NULL CHECK (length(trim(provider_subject)) > 0),
  email text,
  verified_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT user_identity_provider_subject_unique UNIQUE (provider, provider_subject)
);

CREATE UNIQUE INDEX user_identity_email_lower_unique
  ON user_identity (lower(email))
  WHERE email IS NOT NULL;

CREATE INDEX user_identity_user_idx ON user_identity (user_id);

CREATE TABLE password_credential (
  user_id uuid PRIMARY KEY REFERENCES app_user(id),
  password_hash text NOT NULL CHECK (length(password_hash) > 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE auth_session (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES app_user(id),
  refresh_hash text NOT NULL UNIQUE,
  family_id uuid NOT NULL,
  device_id text,
  expires_at timestamptz NOT NULL,
  revoked_at timestamptz,
  last_used_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (revoked_at IS NULL OR revoked_at >= created_at)
);

CREATE INDEX auth_session_user_active_idx
  ON auth_session (user_id, expires_at)
  WHERE revoked_at IS NULL;

CREATE TABLE role (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code text NOT NULL UNIQUE CHECK (length(trim(code)) > 0),
  description text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE permission (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code text NOT NULL UNIQUE CHECK (length(trim(code)) > 0),
  description text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE role_permission (
  role_id uuid NOT NULL REFERENCES role(id),
  permission_id uuid NOT NULL REFERENCES permission(id),
  PRIMARY KEY (role_id, permission_id)
);

CREATE INDEX role_permission_permission_idx
  ON role_permission (permission_id, role_id);

CREATE TABLE user_role (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES app_user(id),
  role_id uuid NOT NULL REFERENCES role(id),
  scope_type text NOT NULL DEFAULT 'global',
  scope_id uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (
    (scope_type = 'global' AND scope_id IS NULL)
    OR (scope_type <> 'global' AND scope_id IS NOT NULL)
  )
);

CREATE UNIQUE INDEX user_role_global_unique
  ON user_role (user_id, role_id)
  WHERE scope_id IS NULL;

CREATE UNIQUE INDEX user_role_scoped_unique
  ON user_role (user_id, role_id, scope_type, scope_id)
  WHERE scope_id IS NOT NULL;

CREATE INDEX user_role_role_idx ON user_role (role_id, user_id);
