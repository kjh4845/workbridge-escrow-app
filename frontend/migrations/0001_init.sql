-- WorkBridge D1 schema
-- Source of truth:
-- - D1: ContractPost, pre-contract chat, profiles, file metadata, agreement links.
-- - Chain: Agreement state, roles, milestone state, balances, payouts, refunds.

PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS contract_posts (
  id TEXT PRIMARY KEY,
  poster_address TEXT NOT NULL,
  title TEXT NOT NULL,
  category_group TEXT NOT NULL,
  category TEXT NOT NULL,
  budget_amount TEXT NOT NULL,
  budget_token TEXT NOT NULL DEFAULT 'MockUSDC',
  deadline TEXT NOT NULL,
  requirements_file_id TEXT,
  requirements_uri TEXT NOT NULL,
  summary TEXT NOT NULL,
  preferred_arbiter_address TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('draft', 'open', 'in_discussion', 'converted', 'closed')),
  language TEXT NOT NULL CHECK (language IN ('ko', 'en')),
  selected_thread_id TEXT,
  converted_agreement_id TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE INDEX IF NOT EXISTS idx_contract_posts_status_created
  ON contract_posts(status, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_contract_posts_poster
  ON contract_posts(poster_address, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_contract_posts_category
  ON contract_posts(category_group, category, created_at DESC);

CREATE TABLE IF NOT EXISTS contract_post_milestones (
  id TEXT PRIMARY KEY,
  post_id TEXT NOT NULL REFERENCES contract_posts(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  deliverable TEXT NOT NULL,
  acceptance_criteria TEXT NOT NULL,
  payout_amount TEXT NOT NULL,
  due_date TEXT NOT NULL,
  sort_order INTEGER NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  UNIQUE(post_id, sort_order)
);

CREATE INDEX IF NOT EXISTS idx_contract_post_milestones_post
  ON contract_post_milestones(post_id, sort_order);

CREATE TABLE IF NOT EXISTS chat_threads (
  id TEXT PRIMARY KEY,
  post_id TEXT NOT NULL REFERENCES contract_posts(id) ON DELETE CASCADE,
  poster_address TEXT NOT NULL,
  freelancer_address TEXT NOT NULL,
  converted_agreement_id TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  last_message_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  UNIQUE(post_id, freelancer_address)
);

CREATE INDEX IF NOT EXISTS idx_chat_threads_poster
  ON chat_threads(poster_address, last_message_at DESC);

CREATE INDEX IF NOT EXISTS idx_chat_threads_freelancer
  ON chat_threads(freelancer_address, last_message_at DESC);

CREATE TABLE IF NOT EXISTS chat_messages (
  id TEXT PRIMARY KEY,
  thread_id TEXT NOT NULL REFERENCES chat_threads(id) ON DELETE CASCADE,
  post_id TEXT NOT NULL REFERENCES contract_posts(id) ON DELETE CASCADE,
  sender_address TEXT NOT NULL,
  body TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  edited_at TEXT,
  deleted_at TEXT
);

CREATE INDEX IF NOT EXISTS idx_chat_messages_thread_created
  ON chat_messages(thread_id, created_at ASC);

CREATE TABLE IF NOT EXISTS agreement_links (
  agreement_id TEXT PRIMARY KEY,
  post_id TEXT NOT NULL REFERENCES contract_posts(id) ON DELETE RESTRICT,
  thread_id TEXT NOT NULL REFERENCES chat_threads(id) ON DELETE RESTRICT,
  client_address TEXT NOT NULL,
  freelancer_address TEXT NOT NULL,
  arbiter_address TEXT NOT NULL,
  chain_id INTEGER NOT NULL,
  escrow_address TEXT NOT NULL,
  created_tx_hash TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE INDEX IF NOT EXISTS idx_agreement_links_client
  ON agreement_links(client_address, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_agreement_links_freelancer
  ON agreement_links(freelancer_address, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_agreement_links_arbiter
  ON agreement_links(arbiter_address, created_at DESC);

CREATE TABLE IF NOT EXISTS user_profiles (
  wallet_address TEXT PRIMARY KEY,
  slug TEXT UNIQUE,
  display_name TEXT,
  poster_type TEXT CHECK (poster_type IN ('company', 'individual')),
  bio TEXT,
  website_url TEXT,
  preferred_token TEXT NOT NULL DEFAULT 'MockUSDC',
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE TABLE IF NOT EXISTS file_metadata (
  id TEXT PRIMARY KEY,
  owner_address TEXT NOT NULL,
  purpose TEXT NOT NULL CHECK (purpose IN ('requirements', 'submission', 'dispute_reason', 'resolution')),
  related_type TEXT NOT NULL CHECK (related_type IN ('post', 'agreement', 'milestone', 'dispute')),
  related_id TEXT NOT NULL,
  r2_key TEXT,
  external_uri TEXT,
  content_type TEXT,
  size INTEGER,
  sha256 TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  CHECK (r2_key IS NOT NULL OR external_uri IS NOT NULL)
);

CREATE INDEX IF NOT EXISTS idx_file_metadata_related
  ON file_metadata(related_type, related_id, purpose);

CREATE INDEX IF NOT EXISTS idx_file_metadata_owner
  ON file_metadata(owner_address, created_at DESC);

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

CREATE TABLE IF NOT EXISTS agreement_event_cache (
  id TEXT PRIMARY KEY,
  agreement_id TEXT NOT NULL,
  milestone_id TEXT,
  event_name TEXT NOT NULL,
  tx_hash TEXT NOT NULL,
  log_index INTEGER NOT NULL,
  block_number INTEGER NOT NULL,
  payload_json TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  UNIQUE(tx_hash, log_index)
);

CREATE INDEX IF NOT EXISTS idx_agreement_event_cache_agreement
  ON agreement_event_cache(agreement_id, block_number, log_index);

CREATE TABLE IF NOT EXISTS auth_nonces (
  nonce TEXT PRIMARY KEY,
  wallet_address TEXT NOT NULL,
  message_hash TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE INDEX IF NOT EXISTS idx_auth_nonces_wallet_created
  ON auth_nonces(wallet_address, created_at DESC);
