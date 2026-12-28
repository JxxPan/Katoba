ALTER TABLE users ADD COLUMN pending_email TEXT;
ALTER TABLE users ADD COLUMN email_change_token_hash TEXT;
ALTER TABLE users ADD COLUMN email_change_expires_at INTEGER;
CREATE INDEX IF NOT EXISTS idx_users_email_change_token_hash ON users(email_change_token_hash);
