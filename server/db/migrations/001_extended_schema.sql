-- FinNexa Extended Schema Migration (001)
-- Moves previously in-memory-only entities to persistent, indexed MySQL tables.
-- Safe to run repeatedly (idempotent via CREATE TABLE IF NOT EXISTS).

CREATE TABLE IF NOT EXISTS razorpay_orders (
  id BIGINT AUTO_INCREMENT PRIMARY KEY,
  order_id VARCHAR(100) NOT NULL UNIQUE,
  user_id INT NOT NULL,
  amount_inr DECIMAL(15, 2) NOT NULL,
  currency VARCHAR(10) NOT NULL DEFAULT 'INR',
  mode VARCHAR(32) NOT NULL DEFAULT 'SANDBOX_SIMULATION',
  payment_id VARCHAR(100) NULL UNIQUE,
  status ENUM('created', 'paid', 'failed', 'expired') NOT NULL DEFAULT 'created',
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX idx_rzp_user (user_id),
  INDEX idx_rzp_status (status)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS ipos (
  id VARCHAR(64) PRIMARY KEY,
  name VARCHAR(200) NOT NULL,
  symbol VARCHAR(40) NOT NULL,
  category VARCHAR(60) NOT NULL DEFAULT 'MAINBOARD',
  price_band_min DECIMAL(10, 2) NOT NULL,
  price_band_max DECIMAL(10, 2) NOT NULL,
  lot_size INT NOT NULL,
  issue_size VARCHAR(100) NULL,
  open_date DATE NULL,
  close_date DATE NULL,
  listing_date DATE NULL,
  gmp DECIMAL(10, 2) DEFAULT 0.00,
  status ENUM('UPCOMING', 'OPEN', 'CLOSED', 'LISTED') NOT NULL DEFAULT 'UPCOMING',
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS ipo_applications (
  id BIGINT AUTO_INCREMENT PRIMARY KEY,
  application_no VARCHAR(80) NOT NULL UNIQUE,
  user_id INT NOT NULL,
  ipo_id VARCHAR(64) NOT NULL,
  lots INT NOT NULL DEFAULT 1,
  bid_price DECIMAL(10, 2) NOT NULL,
  amount_blocked DECIMAL(15, 2) NOT NULL,
  upi_id VARCHAR(120) NULL,
  status ENUM('APPLIED', 'ALLOTTED', 'NOT_ALLOTTED', 'CANCELLED') NOT NULL DEFAULT 'APPLIED',
  applied_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_ipo_app_user (user_id),
  INDEX idx_ipo_app_ipo (ipo_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS mutual_fund_holdings (
  id BIGINT AUTO_INCREMENT PRIMARY KEY,
  user_id INT NOT NULL,
  fund_id VARCHAR(64) NOT NULL,
  fund_name VARCHAR(200) NOT NULL,
  category VARCHAR(80) NULL,
  folio_number VARCHAR(80) NOT NULL,
  units DECIMAL(18, 4) NOT NULL DEFAULT 0.0000,
  invested_amount DECIMAL(15, 2) NOT NULL DEFAULT 0.00,
  average_nav DECIMAL(12, 4) NOT NULL DEFAULT 0.0000,
  purchase_date DATE NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uniq_user_fund (user_id, fund_id),
  INDEX idx_mf_user (user_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS sip_plans (
  id BIGINT AUTO_INCREMENT PRIMARY KEY,
  sip_code VARCHAR(64) NOT NULL UNIQUE,
  user_id INT NOT NULL,
  fund_id VARCHAR(64) NOT NULL,
  fund_name VARCHAR(200) NOT NULL,
  frequency ENUM('WEEKLY', 'MONTHLY', 'QUARTERLY') NOT NULL DEFAULT 'MONTHLY',
  installment_amount DECIMAL(12, 2) NOT NULL,
  sip_day TINYINT NOT NULL DEFAULT 10,
  duration_months INT NOT NULL DEFAULT 36,
  expected_return DECIMAL(5, 2) DEFAULT 12.00,
  status ENUM('ACTIVE', 'PAUSED', 'CANCELLED', 'COMPLETED') NOT NULL DEFAULT 'ACTIVE',
  installments_paid INT NOT NULL DEFAULT 0,
  total_invested DECIMAL(15, 2) NOT NULL DEFAULT 0.00,
  units_allocated DECIMAL(18, 4) NOT NULL DEFAULT 0.0000,
  next_installment_date DATE NULL,
  start_date DATE NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX idx_sip_user (user_id),
  INDEX idx_sip_status (status)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS fno_positions (
  id BIGINT AUTO_INCREMENT PRIMARY KEY,
  user_id INT NOT NULL,
  symbol VARCHAR(64) NOT NULL,
  instrument_type ENUM('FUT', 'CE', 'PE') NOT NULL,
  strike_price DECIMAL(12, 2) NULL,
  expiry_date DATE NOT NULL,
  side ENUM('BUY', 'SELL') NOT NULL,
  lots INT NOT NULL,
  lot_size INT NOT NULL,
  avg_price DECIMAL(12, 2) NOT NULL,
  margin_blocked DECIMAL(15, 2) NOT NULL DEFAULT 0.00,
  status ENUM('OPEN', 'CLOSED', 'EXPIRED') NOT NULL DEFAULT 'OPEN',
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX idx_fno_user_status (user_id, status)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS bank_accounts (
  id BIGINT AUTO_INCREMENT PRIMARY KEY,
  user_id INT NOT NULL,
  bank_name VARCHAR(120) NOT NULL,
  account_holder VARCHAR(150) NOT NULL,
  masked_account VARCHAR(40) NOT NULL,
  ifsc VARCHAR(20) NOT NULL,
  is_primary TINYINT(1) NOT NULL DEFAULT 0,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_bank_user (user_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS announcements (
  id BIGINT AUTO_INCREMENT PRIMARY KEY,
  title VARCHAR(200) NOT NULL,
  category VARCHAR(60) NOT NULL DEFAULT 'MARKET_ALERT',
  message TEXT NOT NULL,
  severity ENUM('INFO', 'WARNING', 'CRITICAL') NOT NULL DEFAULT 'INFO',
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS audit_logs (
  id BIGINT AUTO_INCREMENT PRIMARY KEY,
  user_id INT NULL,
  action VARCHAR(100) NOT NULL,
  entity_type VARCHAR(60) NULL,
  entity_id VARCHAR(100) NULL,
  ip_address VARCHAR(64) NULL,
  metadata JSON NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_audit_user (user_id),
  INDEX idx_audit_action (action)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS revoked_tokens (
  token_hash CHAR(64) PRIMARY KEY,
  expires_at DATETIME NOT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_revoked_exp (expires_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS otp_challenges (
  challenge_key VARCHAR(200) PRIMARY KEY,
  otp_hash VARCHAR(120) NOT NULL,
  expires_at BIGINT NOT NULL,
  attempts INT NOT NULL DEFAULT 0,
  last_sent_at BIGINT NOT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_otp_exp (expires_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS user_investor_profiles (
  user_id INT PRIMARY KEY,
  dob DATE NULL,
  gender VARCHAR(20) NULL,
  marital_status VARCHAR(20) NULL,
  city VARCHAR(100) NULL,
  pincode VARCHAR(10) NULL,
  occupation VARCHAR(80) NULL,
  annual_income VARCHAR(60) NULL,
  trading_experience VARCHAR(40) NULL,
  investor_type VARCHAR(60) NULL,
  risk_appetite VARCHAR(30) NULL,
  investment_goal VARCHAR(60) NULL,
  nominee_name VARCHAR(150) NULL,
  nominee_relation VARCHAR(40) NULL,
  is_pep TINYINT(1) NOT NULL DEFAULT 0,
  indian_tax_resident TINYINT(1) NOT NULL DEFAULT 1,
  kra_consent TINYINT(1) NOT NULL DEFAULT 0,
  onboarding_completed TINYINT(1) NOT NULL DEFAULT 0,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS order_triggers (
  id VARCHAR(40) PRIMARY KEY,
  user_id INT NOT NULL,
  symbol VARCHAR(40) NOT NULL,
  side ENUM('BUY', 'SELL') NOT NULL,
  trigger_type ENUM('STOP_LOSS', 'TARGET', 'GTT', 'TRAILING_SL') NOT NULL,
  `condition` ENUM('GTE', 'LTE') NOT NULL,
  trigger_price DECIMAL(12, 2) NOT NULL,
  limit_price DECIMAL(12, 2) NULL,
  trail_percent DECIMAL(6, 3) NULL,
  watermark_price DECIMAL(12, 2) NULL,
  qty INT NOT NULL,
  status ENUM('ACTIVE', 'TRIGGERED', 'CANCELLED') NOT NULL DEFAULT 'ACTIVE',
  triggered_at DATETIME NULL,
  triggered_price DECIMAL(12, 2) NULL,
  cancelled_at DATETIME NULL,
  execution_status VARCHAR(32) NULL,
  execution_order_id VARCHAR(80) NULL,
  execution_message VARCHAR(255) NULL,
  created_at DATETIME NOT NULL,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX idx_triggers_user (user_id),
  INDEX idx_triggers_status (status)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
