-- FinPlanner schema (portable SQLite / MySQL). {PK} and {TEXT} are replaced by the migrator.
-- Money is stored as integer cents.
CREATE TABLE IF NOT EXISTS users (
  id {PK},
  email VARCHAR(190) NOT NULL UNIQUE,
  name VARCHAR(120) NOT NULL,
  password_hash VARCHAR(255) NOT NULL,
  settings {TEXT},
  totp_secret {TEXT},
  totp_enabled INTEGER NOT NULL DEFAULT 0,
  recovery_codes {TEXT},
  totp_last INTEGER NOT NULL DEFAULT 0,
  created_at VARCHAR(25) NOT NULL
);
CREATE TABLE IF NOT EXISTS accounts (
  id {PK},
  user_id INTEGER NOT NULL,
  name VARCHAR(120) NOT NULL,
  type VARCHAR(20) NOT NULL,
  institution VARCHAR(120),
  currency VARCHAR(3) NOT NULL DEFAULT 'USD',
  opening_balance BIGINT NOT NULL DEFAULT 0,
  credit_limit BIGINT NOT NULL DEFAULT 0,
  apr INTEGER NOT NULL DEFAULT 0,
  due_day INTEGER NOT NULL DEFAULT 0,
  closed INTEGER NOT NULL DEFAULT 0,
  hidden INTEGER NOT NULL DEFAULT 0,
  sort INTEGER NOT NULL DEFAULT 0,
  external_id VARCHAR(190),
  connection_id INTEGER,
  last_synced VARCHAR(25),
  notes {TEXT},
  private_for INTEGER,
  created_at VARCHAR(25) NOT NULL
);
CREATE INDEX idx_accounts_user ON accounts(user_id);
CREATE TABLE IF NOT EXISTS categories (
  id {PK},
  user_id INTEGER NOT NULL,
  name VARCHAR(120) NOT NULL,
  parent_id INTEGER,
  kind VARCHAR(10) NOT NULL DEFAULT 'expense',
  color VARCHAR(9),
  budget_type VARCHAR(10) NOT NULL DEFAULT 'flex',
  rollover INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX idx_categories_user ON categories(user_id);
CREATE TABLE IF NOT EXISTS transactions (
  id {PK},
  user_id INTEGER NOT NULL,
  account_id INTEGER NOT NULL,
  date VARCHAR(10) NOT NULL,
  amount BIGINT NOT NULL,
  payee VARCHAR(190),
  original_payee VARCHAR(190),
  category_id INTEGER,
  memo VARCHAR(500),
  check_no VARCHAR(20),
  status VARCHAR(12) NOT NULL DEFAULT 'cleared',
  transfer_id INTEGER,
  external_id VARCHAR(190),
  batch_id INTEGER,
  is_split INTEGER NOT NULL DEFAULT 0,
  tags VARCHAR(300),
  reviewed INTEGER NOT NULL DEFAULT 1,
  excluded INTEGER NOT NULL DEFAULT 0,
  flagged INTEGER NOT NULL DEFAULT 0,
  tax_tag VARCHAR(30),
  created_at VARCHAR(25) NOT NULL
);
CREATE TABLE IF NOT EXISTS goal_contrib (
  id {PK},
  user_id INTEGER NOT NULL,
  goal_id INTEGER NOT NULL,
  date VARCHAR(10) NOT NULL,
  amount BIGINT NOT NULL,
  note VARCHAR(200),
  created_at VARCHAR(25) NOT NULL
);
CREATE TABLE IF NOT EXISTS health_log (
  id {PK},
  user_id INTEGER NOT NULL,
  date VARCHAR(10) NOT NULL,
  score INTEGER NOT NULL,
  control INTEGER NOT NULL,
  growth INTEGER NOT NULL,
  resilience INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS dup_dismissed (
  id {PK},
  user_id INTEGER NOT NULL,
  dkey VARCHAR(120) NOT NULL
);
CREATE TABLE IF NOT EXISTS passkeys (
  id {PK},
  user_id INTEGER NOT NULL,
  cred_id VARCHAR(255) NOT NULL,
  pubkey {TEXT} NOT NULL,
  sign_count INTEGER NOT NULL DEFAULT 0,
  name VARCHAR(80),
  created_at VARCHAR(25),
  last_used VARCHAR(25)
);
CREATE TABLE IF NOT EXISTS change_log (
  id {PK},
  user_id INTEGER NOT NULL,
  at VARCHAR(25) NOT NULL,
  entity VARCHAR(20) NOT NULL,
  entity_id INTEGER NOT NULL,
  action VARCHAR(10) NOT NULL,
  label VARCHAR(200),
  before_json {TEXT},
  undone INTEGER NOT NULL DEFAULT 0,
  by_user INTEGER
);
CREATE TABLE IF NOT EXISTS index_prices (
  id {PK},
  symbol VARCHAR(20) NOT NULL,
  date VARCHAR(10) NOT NULL,
  close BIGINT NOT NULL
);
CREATE TABLE IF NOT EXISTS tx_files (
  id {PK},
  user_id INTEGER NOT NULL,
  transaction_id INTEGER NOT NULL,
  name VARCHAR(190) NOT NULL,
  mime VARCHAR(100) NOT NULL,
  size INTEGER NOT NULL,
  data {TEXT} NOT NULL,
  created_at VARCHAR(25) NOT NULL
);
CREATE INDEX idx_tx_user_date ON transactions(user_id, date);
CREATE INDEX idx_tx_account ON transactions(account_id, date);
CREATE INDEX idx_tx_ext ON transactions(user_id, external_id);
CREATE TABLE IF NOT EXISTS splits (
  id {PK},
  transaction_id INTEGER NOT NULL,
  category_id INTEGER,
  amount BIGINT NOT NULL,
  memo VARCHAR(300)
);
CREATE INDEX idx_splits_tx ON splits(transaction_id);
CREATE TABLE IF NOT EXISTS rules (
  id {PK},
  user_id INTEGER NOT NULL,
  match_type VARCHAR(10) NOT NULL DEFAULT 'contains',
  pattern VARCHAR(190) NOT NULL,
  rename_to VARCHAR(190),
  category_id INTEGER,
  tags VARCHAR(300)
);
CREATE TABLE IF NOT EXISTS budgets (
  id {PK},
  user_id INTEGER NOT NULL,
  category_id INTEGER NOT NULL,
  month VARCHAR(7) NOT NULL,
  amount BIGINT NOT NULL
);
CREATE UNIQUE INDEX idx_budget_unique ON budgets(user_id, category_id, month);
CREATE TABLE IF NOT EXISTS goals (
  id {PK},
  user_id INTEGER NOT NULL,
  name VARCHAR(120) NOT NULL,
  kind VARCHAR(10) NOT NULL DEFAULT 'save',
  target BIGINT NOT NULL,
  current BIGINT NOT NULL DEFAULT 0,
  account_id INTEGER,
  target_date VARCHAR(10),
  monthly BIGINT NOT NULL DEFAULT 0,
  color VARCHAR(9),
  created_at VARCHAR(25) NOT NULL
);
CREATE TABLE IF NOT EXISTS recurring (
  id {PK},
  user_id INTEGER NOT NULL,
  kind VARCHAR(10) NOT NULL DEFAULT 'bill',
  name VARCHAR(120) NOT NULL,
  amount BIGINT NOT NULL,
  frequency VARCHAR(12) NOT NULL DEFAULT 'monthly',
  next_date VARCHAR(10) NOT NULL,
  account_id INTEGER,
  category_id INTEGER,
  autopay INTEGER NOT NULL DEFAULT 0,
  active INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS securities (
  id {PK},
  user_id INTEGER NOT NULL,
  symbol VARCHAR(20) NOT NULL,
  name VARCHAR(120),
  type VARCHAR(20) NOT NULL DEFAULT 'stock',
  price BIGINT NOT NULL DEFAULT 0,
  prev_price BIGINT NOT NULL DEFAULT 0,
  price_date VARCHAR(10)
);
CREATE TABLE IF NOT EXISTS investment_tx (
  id {PK},
  user_id INTEGER NOT NULL,
  account_id INTEGER NOT NULL,
  security_id INTEGER,
  date VARCHAR(10) NOT NULL,
  action VARCHAR(12) NOT NULL,
  quantity DOUBLE PRECISION NOT NULL DEFAULT 0,
  price BIGINT NOT NULL DEFAULT 0,
  fees BIGINT NOT NULL DEFAULT 0,
  amount BIGINT NOT NULL DEFAULT 0,
  memo VARCHAR(300)
);
CREATE INDEX idx_invtx_account ON investment_tx(account_id);
CREATE TABLE IF NOT EXISTS security_prices (
  id {PK},
  security_id INTEGER NOT NULL,
  date VARCHAR(10) NOT NULL,
  price BIGINT NOT NULL
);
CREATE UNIQUE INDEX idx_secprice ON security_prices(security_id, date);
CREATE TABLE IF NOT EXISTS watchlist (
  id {PK},
  user_id INTEGER NOT NULL,
  symbol VARCHAR(20) NOT NULL,
  name VARCHAR(120),
  price BIGINT NOT NULL DEFAULT 0,
  prev_close BIGINT NOT NULL DEFAULT 0,
  target_price BIGINT,
  note VARCHAR(300)
);
CREATE TABLE IF NOT EXISTS networth_snapshots (
  id {PK},
  user_id INTEGER NOT NULL,
  date VARCHAR(10) NOT NULL,
  assets BIGINT NOT NULL,
  liabilities BIGINT NOT NULL
);
CREATE UNIQUE INDEX idx_nw_unique ON networth_snapshots(user_id, date);
CREATE TABLE IF NOT EXISTS bank_connections (
  id {PK},
  user_id INTEGER NOT NULL,
  provider VARCHAR(20) NOT NULL,
  access_enc {TEXT} NOT NULL,
  status VARCHAR(20) NOT NULL DEFAULT 'active',
  last_sync VARCHAR(25),
  error VARCHAR(300),
  label VARCHAR(190),
  ignored {TEXT},
  sync_cursor {TEXT},
  created_at VARCHAR(25) NOT NULL
);
CREATE TABLE IF NOT EXISTS import_batches (
  id {PK},
  user_id INTEGER NOT NULL,
  filename VARCHAR(190),
  format VARCHAR(10),
  tx_count INTEGER NOT NULL DEFAULT 0,
  created_at VARCHAR(25) NOT NULL
);
CREATE TABLE IF NOT EXISTS login_log (
  id {PK},
  user_id INTEGER NOT NULL,
  at VARCHAR(25) NOT NULL,
  ip VARCHAR(64),
  ua VARCHAR(255),
  ua_hash VARCHAR(40),
  new_device INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS login_attempts (
  id {PK},
  ip VARCHAR(45) NOT NULL,
  at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS refunds (
  id {PK},
  user_id INTEGER NOT NULL,
  name VARCHAR(120) NOT NULL,
  amount BIGINT NOT NULL DEFAULT 0,
  expected_date VARCHAR(10),
  account_id INTEGER,
  status VARCHAR(10) NOT NULL DEFAULT 'waiting',
  note VARCHAR(255)
);
CREATE TABLE IF NOT EXISTS credit_scores (
  id {PK},
  user_id INTEGER NOT NULL,
  date VARCHAR(10) NOT NULL,
  score INTEGER NOT NULL,
  source VARCHAR(60)
);

CREATE TABLE IF NOT EXISTS saved_reports (
  id {PK},
  user_id INTEGER NOT NULL,
  name VARCHAR(120) NOT NULL,
  config {TEXT} NOT NULL,
  created_at VARCHAR(25) NOT NULL
);

CREATE TABLE IF NOT EXISTS spend_watch (
  id {PK},
  user_id INTEGER NOT NULL,
  name VARCHAR(120) NOT NULL,
  config {TEXT} NOT NULL,
  color VARCHAR(9),
  created_at VARCHAR(25) NOT NULL
);

CREATE TABLE IF NOT EXISTS alert_state (
  id {PK},
  user_id INTEGER NOT NULL,
  akey VARCHAR(120) NOT NULL,
  until VARCHAR(10) NOT NULL
);

CREATE TABLE IF NOT EXISTS share_links (
  id {PK},
  user_id INTEGER NOT NULL,
  label VARCHAR(120) NOT NULL,
  token_hash VARCHAR(64) NOT NULL,
  token_enc {TEXT} NOT NULL,
  sections {TEXT} NOT NULL,
  pin_hash VARCHAR(255),
  expires_at VARCHAR(25),
  revoked INTEGER NOT NULL DEFAULT 0,
  fails INTEGER NOT NULL DEFAULT 0,
  locked_until INTEGER NOT NULL DEFAULT 0,
  views INTEGER NOT NULL DEFAULT 0,
  last_seen VARCHAR(25),
  created_at VARCHAR(25) NOT NULL
);
CREATE INDEX idx_share_hash ON share_links(token_hash);

CREATE TABLE IF NOT EXISTS household_members (
  id {PK},
  owner_id INTEGER NOT NULL,
  user_id INTEGER NOT NULL,
  role VARCHAR(10) NOT NULL DEFAULT 'viewer',
  created_at VARCHAR(25) NOT NULL
);
CREATE INDEX idx_hh_user ON household_members(user_id);
CREATE TABLE IF NOT EXISTS household_invites (
  id {PK},
  owner_id INTEGER NOT NULL,
  role VARCHAR(10) NOT NULL DEFAULT 'viewer',
  label VARCHAR(120),
  token_hash VARCHAR(64) NOT NULL,
  token_enc {TEXT} NOT NULL,
  expires_at VARCHAR(25) NOT NULL,
  used_by INTEGER,
  created_at VARCHAR(25) NOT NULL
);
CREATE INDEX idx_hhi_hash ON household_invites(token_hash);

CREATE TABLE IF NOT EXISTS split_expenses (
  id {PK},
  owner_id INTEGER NOT NULL,
  date VARCHAR(10) NOT NULL,
  description VARCHAR(200) NOT NULL,
  amount BIGINT NOT NULL,
  paid_by INTEGER NOT NULL,
  shares {TEXT} NOT NULL,
  category VARCHAR(80),
  note {TEXT},
  created_by INTEGER NOT NULL,
  created_at VARCHAR(25) NOT NULL
);
CREATE INDEX idx_split_owner ON split_expenses(owner_id, date);
CREATE TABLE IF NOT EXISTS split_settlements (
  id {PK},
  owner_id INTEGER NOT NULL,
  date VARCHAR(10) NOT NULL,
  from_user INTEGER NOT NULL,
  to_user INTEGER NOT NULL,
  amount BIGINT NOT NULL,
  note VARCHAR(200),
  created_by INTEGER NOT NULL,
  created_at VARCHAR(25) NOT NULL
);
CREATE INDEX idx_settle_owner ON split_settlements(owner_id, date);

CREATE TABLE IF NOT EXISTS report_schedules (
  id {PK},
  user_id INTEGER NOT NULL,
  name VARCHAR(160) NOT NULL,
  source VARCHAR(10) NOT NULL DEFAULT 'summary',
  saved_id INTEGER,
  frequency VARCHAR(10) NOT NULL DEFAULT 'monthly',
  dow INTEGER NOT NULL DEFAULT 1,
  dom INTEGER NOT NULL DEFAULT 1,
  recipients {TEXT},
  attach_pdf INTEGER NOT NULL DEFAULT 1,
  active INTEGER NOT NULL DEFAULT 1,
  last_sent VARCHAR(10),
  last_status VARCHAR(200),
  created_at VARCHAR(25) NOT NULL
);
CREATE INDEX idx_rsched_user ON report_schedules(user_id);

CREATE TABLE IF NOT EXISTS password_resets (
  id {PK},
  user_id INTEGER NOT NULL,
  token_hash VARCHAR(64) NOT NULL,
  ip VARCHAR(45),
  expires_at VARCHAR(19) NOT NULL,
  created_at VARCHAR(19) NOT NULL
);
CREATE INDEX idx_pwreset_hash ON password_resets(token_hash);
