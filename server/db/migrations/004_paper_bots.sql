-- 004_paper_bots.sql
-- Persistent storage for sandbox paper-trading bots and their decision logs

CREATE TABLE IF NOT EXISTS paper_trading_bots (
  id VARCHAR(64) PRIMARY KEY,
  user_key VARCHAR(128) NOT NULL,
  symbol VARCHAR(32) NOT NULL,
  strategy VARCHAR(48) NOT NULL,
  status VARCHAR(32) NOT NULL DEFAULT 'ACTIVE',
  capital_per_trade DECIMAL(14,2) NOT NULL DEFAULT 25000.00,
  stop_loss_pct DECIMAL(6,2) NOT NULL DEFAULT 2.00,
  target_pct DECIMAL(6,2) NOT NULL DEFAULT 5.00,
  trailing_stop_pct DECIMAL(6,2) NOT NULL DEFAULT 1.50,
  max_daily_loss DECIMAL(14,2) NOT NULL DEFAULT 2500.00,
  realized_pnl DECIMAL(14,2) NOT NULL DEFAULT 0.00,
  daily_pnl DECIMAL(14,2) NOT NULL DEFAULT 0.00,
  trades_count INT NOT NULL DEFAULT 0,
  winning_trades INT NOT NULL DEFAULT 0,
  step_index INT NOT NULL DEFAULT 0,
  last_price DECIMAL(14,2) NOT NULL DEFAULT 0.00,
  position_json JSON NULL,
  logs_json JSON NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX idx_paper_bots_user (user_key)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
