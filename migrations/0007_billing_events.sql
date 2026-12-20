CREATE TABLE IF NOT EXISTS billing_events (
  event_id TEXT PRIMARY KEY,
  checkout_id TEXT NOT NULL UNIQUE,
  user_id TEXT NOT NULL,
  plan TEXT NOT NULL CHECK (plan IN ('monthly','yearly','lifetime')),
  paid_at INTEGER NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS billing_events_user_paid_idx ON billing_events(user_id, paid_at);