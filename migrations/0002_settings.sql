-- BoostGrid SMM Panel — Dynamic Application Settings Migration (ZERO runtime DDL)
-- Idempotent migration for existing & fresh Cloudflare D1 databases

CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL DEFAULT '',
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
