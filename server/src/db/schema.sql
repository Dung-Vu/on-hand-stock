-- Lược đồ tự chạy khi server khởi động; chỉ bổ sung, không DROP hay đổi kiểu để giữ tương thích ngược với bản cũ.

CREATE TABLE IF NOT EXISTS users (
  id SERIAL PRIMARY KEY,
  username VARCHAR(50) UNIQUE NOT NULL,
  password_hash VARCHAR(255) NOT NULL,
  role VARCHAR(20) NOT NULL DEFAULT 'counter' CHECK (role IN ('admin', 'counter')),
  is_active BOOLEAN NOT NULL DEFAULT true,
  token_version INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  last_login_at TIMESTAMPTZ,
  created_by INTEGER REFERENCES users(id)
);

ALTER TABLE users ADD COLUMN IF NOT EXISTS token_version INTEGER NOT NULL DEFAULT 0;

CREATE INDEX IF NOT EXISTS idx_users_username ON users(username);
CREATE INDEX IF NOT EXISTS idx_users_role ON users(role);
CREATE INDEX IF NOT EXISTS idx_users_active ON users(is_active);

CREATE TABLE IF NOT EXISTS stocktake_sessions (
  id SERIAL PRIMARY KEY,
  month VARCHAR(7) NOT NULL CHECK (month ~ '^\d{4}-\d{2}$'),
  warehouse VARCHAR(100) NOT NULL,
  status VARCHAR(20) NOT NULL DEFAULT 'in_progress' CHECK (status IN ('draft', 'in_progress', 'locked', 'completed')),
  created_by INTEGER NOT NULL REFERENCES users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  locked_at TIMESTAMPTZ,
  locked_by INTEGER REFERENCES users(id),
  completed_at TIMESTAMPTZ,
  completed_by INTEGER REFERENCES users(id),
  notes TEXT,
  UNIQUE(month, warehouse)
);

CREATE INDEX IF NOT EXISTS idx_stocktake_sessions_month ON stocktake_sessions(month);
CREATE INDEX IF NOT EXISTS idx_stocktake_sessions_warehouse ON stocktake_sessions(warehouse);
CREATE INDEX IF NOT EXISTS idx_stocktake_sessions_status ON stocktake_sessions(status);
CREATE INDEX IF NOT EXISTS idx_stocktake_sessions_created_by ON stocktake_sessions(created_by);
CREATE INDEX IF NOT EXISTS idx_stocktake_sessions_month_warehouse ON stocktake_sessions(month, warehouse);

CREATE TABLE IF NOT EXISTS stocktake_lines (
  id SERIAL PRIMARY KEY,
  session_id INTEGER NOT NULL REFERENCES stocktake_sessions(id) ON DELETE CASCADE,
  product_id INTEGER NOT NULL,
  product_name VARCHAR(255) NOT NULL,
  company VARCHAR(20),
  category VARCHAR(255),
  unit VARCHAR(50),
  system_qty DECIMAL(12,3) NOT NULL DEFAULT 0,
  system_qty_updated_at TIMESTAMPTZ,
  counted_qty DECIMAL(12,3),
  variance DECIMAL(12,3) GENERATED ALWAYS AS (counted_qty - system_qty) STORED,
  note TEXT,
  counted_by INTEGER REFERENCES users(id),
  counted_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(session_id, product_id)
);

ALTER TABLE stocktake_lines ADD COLUMN IF NOT EXISTS company VARCHAR(20);
ALTER TABLE stocktake_lines ADD COLUMN IF NOT EXISTS category VARCHAR(255);
ALTER TABLE stocktake_lines ADD COLUMN IF NOT EXISTS unit VARCHAR(50);
ALTER TABLE stocktake_lines ADD COLUMN IF NOT EXISTS system_qty_updated_at TIMESTAMPTZ;

CREATE INDEX IF NOT EXISTS idx_stocktake_lines_session_id ON stocktake_lines(session_id);
CREATE INDEX IF NOT EXISTS idx_stocktake_lines_product_id ON stocktake_lines(product_id);
CREATE INDEX IF NOT EXISTS idx_stocktake_lines_counted_by ON stocktake_lines(counted_by);
CREATE INDEX IF NOT EXISTS idx_stocktake_lines_session_product ON stocktake_lines(session_id, product_id);

CREATE TABLE IF NOT EXISTS audit_log (
  id SERIAL PRIMARY KEY,
  user_id INTEGER REFERENCES users(id),
  action VARCHAR(50) NOT NULL,
  entity_type VARCHAR(50),
  entity_id INTEGER,
  details JSONB,
  ip_address INET,
  user_agent TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_audit_log_user_id ON audit_log(user_id);
CREATE INDEX IF NOT EXISTS idx_audit_log_action ON audit_log(action);
CREATE INDEX IF NOT EXISTS idx_audit_log_entity ON audit_log(entity_type, entity_id);
CREATE INDEX IF NOT EXISTS idx_audit_log_created_at ON audit_log(created_at);

CREATE OR REPLACE FUNCTION update_updated_at_column()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'update_users_updated_at') THEN
    CREATE TRIGGER update_users_updated_at
      BEFORE UPDATE ON users
      FOR EACH ROW
      EXECUTE FUNCTION update_updated_at_column();
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'update_stocktake_sessions_updated_at') THEN
    CREATE TRIGGER update_stocktake_sessions_updated_at
      BEFORE UPDATE ON stocktake_sessions
      FOR EACH ROW
      EXECUTE FUNCTION update_updated_at_column();
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'update_stocktake_lines_updated_at') THEN
    CREATE TRIGGER update_stocktake_lines_updated_at
      BEFORE UPDATE ON stocktake_lines
      FOR EACH ROW
      EXECUTE FUNCTION update_updated_at_column();
  END IF;
END $$;
