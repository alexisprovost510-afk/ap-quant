CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY, email TEXT NOT NULL UNIQUE, password_hash TEXT NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS login_limits (
  identity TEXT PRIMARY KEY, failures INTEGER NOT NULL, reset_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS demo_connections (
  user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  encrypted_tokens TEXT NOT NULL, server TEXT NOT NULL, accounts_json TEXT NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS research_runs (
  id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at INTEGER NOT NULL, report_json TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_research_user ON research_runs(user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS market_history (
  minute INTEGER NOT NULL,
  symbol TEXT NOT NULL,
  sampled_at INTEGER NOT NULL,
  book_json TEXT NOT NULL,
  PRIMARY KEY (minute, symbol)
);
CREATE INDEX IF NOT EXISTS idx_market_history_symbol_time ON market_history(symbol, sampled_at);

CREATE TABLE IF NOT EXISTS paper_forward_state (
  symbol TEXT NOT NULL,
  fee_bps INTEGER NOT NULL,
  state_json TEXT NOT NULL,
  last_mid REAL NOT NULL,
  last_sampled_at INTEGER NOT NULL,
  PRIMARY KEY (symbol, fee_bps)
);
