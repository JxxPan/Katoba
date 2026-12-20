ALTER TABLE users ADD COLUMN premium_until INTEGER;
ALTER TABLE users ADD COLUMN premium_lifetime INTEGER NOT NULL DEFAULT 0;
CREATE INDEX IF NOT EXISTS users_premium_until_idx ON users(premium_until);
