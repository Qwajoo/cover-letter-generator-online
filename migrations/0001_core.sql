-- 0001_core — the site's own tables, verbatim from the backend contract
-- (.shipsite/plan/backend-contract.md, migration 0001_core).
CREATE TABLE users (id TEXT PRIMARY KEY, google_sub TEXT UNIQUE NOT NULL, email TEXT NOT NULL, created_at TEXT NOT NULL);
CREATE TABLE sessions (token TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id), expires_at TEXT NOT NULL);
CREATE TABLE credit_balance (user_id TEXT PRIMARY KEY REFERENCES users(id), credits INTEGER NOT NULL DEFAULT 0 CHECK (credits >= 0), updated_at TEXT NOT NULL);
CREATE TABLE orders (id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id), pack_id TEXT NOT NULL, amount_usd REAL NOT NULL, provider_ref TEXT UNIQUE, status TEXT NOT NULL, credits_granted INTEGER NOT NULL, created_at TEXT NOT NULL);
CREATE TABLE usage_counters (key TEXT PRIMARY KEY, count INTEGER NOT NULL DEFAULT 0, window_start TEXT NOT NULL);
CREATE INDEX idx_sessions_user ON sessions(user_id);
CREATE INDEX idx_orders_user ON orders(user_id);
