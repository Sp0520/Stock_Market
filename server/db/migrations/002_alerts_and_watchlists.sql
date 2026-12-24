CREATE TABLE IF NOT EXISTS price_alerts (
  id VARCHAR(64) PRIMARY KEY,
  user_id VARCHAR(64) NOT NULL,
  symbol VARCHAR(32) NOT NULL,
  condition_type VARCHAR(16) NOT NULL,
  target_price DECIMAL(14, 2) NOT NULL,
  note VARCHAR(255) DEFAULT '',
  triggered TINYINT(1) DEFAULT 0,
  triggered_price DECIMAL(14, 2) DEFAULT NULL,
  created_at VARCHAR(64) NOT NULL,
  triggered_at VARCHAR(64) DEFAULT NULL,
  INDEX idx_price_alerts_user (user_id),
  INDEX idx_price_alerts_symbol (symbol, triggered)
);

CREATE TABLE IF NOT EXISTS user_watchlist_groups (
  id VARCHAR(64) NOT NULL,
  user_id VARCHAR(64) NOT NULL,
  name VARCHAR(80) NOT NULL,
  symbols_json TEXT NOT NULL,
  is_default TINYINT(1) DEFAULT 0,
  created_at VARCHAR(64) NOT NULL,
  PRIMARY KEY (user_id, id)
);
