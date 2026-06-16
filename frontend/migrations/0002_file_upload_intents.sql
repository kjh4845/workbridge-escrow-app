CREATE TABLE IF NOT EXISTS file_upload_intents (
  id TEXT PRIMARY KEY,
  owner_address TEXT NOT NULL,
  purpose TEXT NOT NULL CHECK (purpose IN ('requirements', 'submission', 'dispute_reason', 'resolution')),
  related_type TEXT NOT NULL CHECK (related_type IN ('post', 'agreement', 'milestone', 'dispute')),
  related_id TEXT NOT NULL,
  r2_key TEXT NOT NULL,
  content_type TEXT NOT NULL,
  size INTEGER NOT NULL,
  sha256 TEXT,
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  uploaded_at TEXT,
  completed_at TEXT
);

CREATE INDEX IF NOT EXISTS idx_file_upload_intents_owner
  ON file_upload_intents(owner_address, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_file_upload_intents_related
  ON file_upload_intents(related_type, related_id, purpose);
