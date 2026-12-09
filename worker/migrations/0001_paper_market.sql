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
