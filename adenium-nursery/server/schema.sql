CREATE TABLE IF NOT EXISTS products (
  id TEXT PRIMARY KEY, data TEXT NOT NULL, version INTEGER NOT NULL DEFAULT 1,
  sort_order BIGSERIAL NOT NULL
);
CREATE TABLE IF NOT EXISTS settings (id INTEGER PRIMARY KEY CHECK(id=1), data TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS orders (
  id TEXT PRIMARY KEY, email TEXT NOT NULL, user_id TEXT, token_hash TEXT NOT NULL,
  request_key TEXT UNIQUE NOT NULL, fingerprint TEXT NOT NULL, gateway_id TEXT UNIQUE,
  payment_id TEXT UNIQUE, payment_status TEXT NOT NULL, fulfillment TEXT NOT NULL,
  expires BIGINT NOT NULL, created BIGINT NOT NULL, data TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS orders_email ON orders(email,created);
CREATE INDEX IF NOT EXISTS orders_user ON orders(user_id,created);
CREATE INDEX IF NOT EXISTS orders_pending ON orders(payment_status,expires);
CREATE TABLE IF NOT EXISTS events (id TEXT PRIMARY KEY, created BIGINT NOT NULL);
CREATE TABLE IF NOT EXISTS audit (id BIGSERIAL PRIMARY KEY, actor TEXT NOT NULL, action TEXT NOT NULL, created BIGINT NOT NULL);
CREATE TABLE IF NOT EXISTS outbox (
  id TEXT PRIMARY KEY, order_id TEXT NOT NULL REFERENCES orders(id), subject TEXT NOT NULL,
  body TEXT NOT NULL, sent INTEGER NOT NULL DEFAULT 0, attempts INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS refunds (
  order_id TEXT PRIMARY KEY REFERENCES orders(id), receipt TEXT UNIQUE NOT NULL,
  gateway_id TEXT, status TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS addresses (user_id TEXT PRIMARY KEY, data TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS media (id TEXT PRIMARY KEY,data TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS payment_attempts (
  order_id TEXT PRIMARY KEY REFERENCES orders(id), provider TEXT NOT NULL,
  merchant_id TEXT UNIQUE NOT NULL, state TEXT NOT NULL, checkout TEXT
);
CREATE TABLE IF NOT EXISTS payment_webhook_jobs (
  id TEXT PRIMARY KEY, order_id TEXT NOT NULL REFERENCES orders(id),
  attempts INTEGER NOT NULL DEFAULT 0, next_try BIGINT NOT NULL DEFAULT 0,
  done INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS community (
  id BIGSERIAL PRIMARY KEY, user_id TEXT NOT NULL, email TEXT NOT NULL,
  name TEXT NOT NULL, kind TEXT NOT NULL, product_id TEXT REFERENCES products(id), rating INTEGER,
  body TEXT NOT NULL, public INTEGER NOT NULL, status TEXT NOT NULL DEFAULT 'pending',
  reply TEXT NOT NULL DEFAULT '', created BIGINT NOT NULL, updated BIGINT NOT NULL,
  version INTEGER NOT NULL DEFAULT 1, verified INTEGER NOT NULL DEFAULT 0
);
CREATE UNIQUE INDEX IF NOT EXISTS community_review_once ON community(user_id,product_id) WHERE kind='review';
CREATE INDEX IF NOT EXISTS community_public ON community(product_id,kind,status,public,id);
CREATE INDEX IF NOT EXISTS community_owner ON community(user_id,id);
CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY, email TEXT UNIQUE NOT NULL,
  role TEXT NOT NULL DEFAULT 'customer' CHECK(role IN ('customer','admin')),
  created BIGINT NOT NULL, totp_secret TEXT, totp_last_step BIGINT NOT NULL DEFAULT -1
);
CREATE TABLE IF NOT EXISTS login_codes (
  email TEXT PRIMARY KEY, digest TEXT NOT NULL, expires BIGINT NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0, sent_at BIGINT NOT NULL
);
CREATE TABLE IF NOT EXISTS auth_sessions (
  token_hash TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires BIGINT NOT NULL, mfa_until BIGINT NOT NULL DEFAULT 0, pending_totp TEXT,
  pending_expires BIGINT NOT NULL DEFAULT 0, mfa_attempts INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS auth_sessions_expiry ON auth_sessions(expires);
