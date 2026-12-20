ALTER TABLE users ADD COLUMN role TEXT NOT NULL DEFAULT 'ученик';

CREATE INDEX IF NOT EXISTS users_role_idx ON users(role);
