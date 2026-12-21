-- BoostGrid SMM Panel — Cloudflare D1 Initial Migration (ZERO runtime DDL)
-- Compatible with SQLite / Cloudflare D1 and Auto Web Delivery pipelines

PRAGMA foreign_keys = ON;

-- 1. Users table (customers, resellers, and admins)
CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'user' CHECK (role IN ('user', 'admin')),
  balance_usd REAL NOT NULL DEFAULT 0.0,
  total_spent_usd REAL NOT NULL DEFAULT 0.0,
  api_key TEXT NOT NULL UNIQUE,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'suspended')),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE INDEX IF NOT EXISTS idx_users_email ON users(email);
CREATE INDEX IF NOT EXISTS idx_users_api_key ON users(api_key);
CREATE INDEX IF NOT EXISTS idx_users_role ON users(role);

-- 2. Service Categories
CREATE TABLE IF NOT EXISTS categories (
  id TEXT PRIMARY KEY,
  slug TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  platform TEXT NOT NULL,
  sort_order INTEGER NOT NULL DEFAULT 0,
  is_active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE INDEX IF NOT EXISTS idx_categories_sort ON categories(is_active, sort_order);
CREATE INDEX IF NOT EXISTS idx_categories_platform ON categories(platform);

-- 3. External SMM API Providers
CREATE TABLE IF NOT EXISTS providers (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  api_url TEXT NOT NULL,
  api_key TEXT NOT NULL,
  markup_percent REAL NOT NULL DEFAULT 25.0,
  currency TEXT NOT NULL DEFAULT 'USD',
  balance REAL NOT NULL DEFAULT 0.0,
  is_active INTEGER NOT NULL DEFAULT 1,
  last_synced_at TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE INDEX IF NOT EXISTS idx_providers_active ON providers(is_active);

-- 4. SMM Services Catalog
CREATE TABLE IF NOT EXISTS services (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  category_id TEXT NOT NULL,
  provider_id TEXT,
  provider_service_id TEXT,
  name TEXT NOT NULL,
  service_type TEXT NOT NULL DEFAULT 'Default',
  rate_per_1000 REAL NOT NULL,
  provider_rate_per_1000 REAL NOT NULL DEFAULT 0.0,
  min_qty INTEGER NOT NULL DEFAULT 100,
  max_qty INTEGER NOT NULL DEFAULT 100000,
  avg_time TEXT NOT NULL DEFAULT '15 mins',
  refill_supported INTEGER NOT NULL DEFAULT 0,
  cancel_supported INTEGER NOT NULL DEFAULT 0,
  dripfeed_supported INTEGER NOT NULL DEFAULT 0,
  description TEXT NOT NULL DEFAULT '',
  is_active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  FOREIGN KEY (category_id) REFERENCES categories(id) ON DELETE CASCADE,
  FOREIGN KEY (provider_id) REFERENCES providers(id) ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS idx_services_category_active ON services(category_id, is_active);
CREATE INDEX IF NOT EXISTS idx_services_provider ON services(provider_id, provider_service_id);

-- 5. Orders
CREATE TABLE IF NOT EXISTS orders (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id TEXT NOT NULL,
  service_id INTEGER NOT NULL,
  provider_id TEXT,
  provider_order_id TEXT,
  link TEXT NOT NULL,
  quantity INTEGER NOT NULL,
  charge_usd REAL NOT NULL,
  start_count INTEGER NOT NULL DEFAULT 0,
  remains INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'Pending' CHECK (status IN ('Pending', 'In Progress', 'Completed', 'Partial', 'Canceled')),
  refill_status TEXT NOT NULL DEFAULT 'None' CHECK (refill_status IN ('None', 'Requested', 'Refilling', 'Completed', 'Rejected')),
  cancel_status TEXT NOT NULL DEFAULT 'None' CHECK (cancel_status IN ('None', 'Requested', 'Approved', 'Rejected')),
  is_drip_feed INTEGER NOT NULL DEFAULT 0,
  drip_runs INTEGER NOT NULL DEFAULT 1,
  drip_interval_minutes INTEGER NOT NULL DEFAULT 0,
  refunded_usd REAL NOT NULL DEFAULT 0.0,
  provider_sync_error TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  FOREIGN KEY (service_id) REFERENCES services(id) ON DELETE RESTRICT,
  FOREIGN KEY (provider_id) REFERENCES providers(id) ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS idx_orders_user_status ON orders(user_id, status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_orders_status_provider ON orders(status, provider_id);
CREATE INDEX IF NOT EXISTS idx_orders_refill ON orders(refill_status);

-- 6. Central TakaPulse Payment Gateway Deposits (bKash, Nagad, Rocket)
-- No local sms_logs table: one Android SMS Forwarder connected to TakaPulse serves all panels.
CREATE TABLE IF NOT EXISTS deposits (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  gateway TEXT NOT NULL DEFAULT 'TakaPulse',
  gateway_invoice_id TEXT UNIQUE,
  checkout_url TEXT NOT NULL DEFAULT '',
  method TEXT NOT NULL DEFAULT 'bKash / Nagad / Rocket',
  sender_number TEXT NOT NULL DEFAULT '',
  trx_id TEXT NOT NULL DEFAULT '',
  amount_bdt REAL NOT NULL,
  amount_usd REAL NOT NULL,
  exchange_rate REAL NOT NULL DEFAULT 120.0,
  status TEXT NOT NULL DEFAULT 'Pending' CHECK (status IN ('Pending', 'Approved', 'Rejected', 'Expired')),
  admin_note TEXT NOT NULL DEFAULT '',
  reviewed_by TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  reviewed_at TEXT,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_deposits_user_created ON deposits(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_deposits_status ON deposits(status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_deposits_invoice ON deposits(gateway_invoice_id);

-- 7. Financial Transactions Ledger
CREATE TABLE IF NOT EXISTS transactions (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  type TEXT NOT NULL CHECK (type IN ('deposit', 'order', 'refund', 'partial_refund', 'adjustment')),
  amount_usd REAL NOT NULL,
  balance_after_usd REAL NOT NULL,
  reference_id TEXT,
  note TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_transactions_user_created ON transactions(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_transactions_type ON transactions(type);

-- 8. Support & Refill Tickets
CREATE TABLE IF NOT EXISTS tickets (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  order_id INTEGER,
  subject TEXT NOT NULL,
  category TEXT NOT NULL DEFAULT 'Order' CHECK (category IN ('Order', 'Refill', 'Payment', 'API', 'Other')),
  message TEXT NOT NULL,
  admin_reply TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'Open' CHECK (status IN ('Open', 'Answered', 'Closed')),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS idx_tickets_user_status ON tickets(user_id, status, created_at DESC);

-- 9. Service Updates & Announcements
CREATE TABLE IF NOT EXISTS announcements (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  message TEXT NOT NULL,
  category TEXT NOT NULL DEFAULT 'Notice' CHECK (category IN ('Fast Running', 'Price Drop', 'Notice', 'New Service')),
  service_id INTEGER,
  is_active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE INDEX IF NOT EXISTS idx_announcements_active ON announcements(is_active, created_at DESC);

-- 10. Dynamic Application Settings (e.g., TakaPulse Gateway config)
CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL DEFAULT '',
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

-- Seed Initial Categories (Idempotent)
INSERT OR IGNORE INTO categories (id, slug, name, platform, sort_order, is_active) VALUES
  ('cat_ig_followers', 'instagram-followers', 'Instagram Followers — High Retention', 'Instagram', 1, 1),
  ('cat_ig_likes', 'instagram-likes-views', 'Instagram Likes, Reels & Views', 'Instagram', 2, 1),
  ('cat_tt_growth', 'tiktok-growth', 'TikTok Followers, Views & Likes', 'TikTok', 3, 1),
  ('cat_yt_monetize', 'youtube-growth', 'YouTube Views, Subscribers & Watchtime', 'YouTube', 4, 1),
  ('cat_fb_page', 'facebook-page', 'Facebook Page Followers & Post Reach', 'Facebook', 5, 1),
  ('cat_tg_members', 'telegram-channel', 'Telegram Channel Members & Views', 'Telegram', 6, 1);

-- Seed Initial Catalog Services (Idempotent)
INSERT OR IGNORE INTO services (id, category_id, provider_id, provider_service_id, name, service_type, rate_per_1000, provider_rate_per_1000, min_qty, max_qty, avg_time, refill_supported, cancel_supported, dripfeed_supported, description, is_active) VALUES
  (101, 'cat_ig_followers', NULL, NULL, 'Instagram Real-Look Followers [30 Days Refill · Instant]', 'Default', 1.45, 1.05, 100, 100000, '12 mins', 1, 1, 1, 'High-retention global profiles with bio and posts. Public account required before ordering. 30-day refill guarantee included.', 1),
  (102, 'cat_ig_followers', NULL, NULL, 'Instagram Organic Quality Followers [365 Days Refill]', 'Default', 2.80, 2.10, 50, 50000, '24 mins', 1, 0, 1, 'Gradual drip-style delivery from aged accounts. Minimal drop rate (<2%) with full 365-day refill protection.', 1),
  (103, 'cat_ig_likes', NULL, NULL, 'Instagram Instant Likes [Non-Drop · Reels & Posts]', 'Default', 0.42, 0.28, 50, 50000, '4 mins', 1, 1, 1, 'Fast likes for posts, carousels, and Reels. Starts within 2-5 minutes. Supports up to 20k/hour speed.', 1),
  (104, 'cat_ig_likes', NULL, NULL, 'Instagram Reels Views [Ultra-Fast · Reach Boost]', 'Default', 0.14, 0.08, 500, 5000000, '3 mins', 0, 0, 1, 'Instant Reels video views with reach impressions. Ideal for boosting viral momentum on fresh uploads.', 1),
  (201, 'cat_tt_growth', NULL, NULL, 'TikTok Followers [Non-Drop · 30 Days Refill]', 'Default', 2.15, 1.60, 100, 100000, '18 mins', 1, 1, 1, 'Stable TikTok followers delivered smoothly. Enter full profile URL or @username. Account must be public.', 1),
  (202, 'cat_tt_growth', NULL, NULL, 'TikTok Video Views [Instant · Max 10M]', 'Default', 0.09, 0.05, 1000, 10000000, '2 mins', 0, 0, 1, 'High-speed TikTok video views with near-instant start. Great for campaign launches and creator boosts.', 1),
  (203, 'cat_tt_growth', NULL, NULL, 'TikTok Likes [High Speed · Refill]', 'Default', 0.58, 0.39, 100, 200000, '7 mins', 1, 1, 1, 'Smooth TikTok post likes with automatic start verification and 15-day refill coverage.', 1),
  (301, 'cat_yt_monetize', NULL, NULL, 'YouTube High-Retention Views [Non-Drop · Lifetime Refill]', 'Default', 2.40, 1.85, 500, 1000000, '35 mins', 1, 0, 1, '2-5 minute average watch retention from external & suggested traffic sources. Safe for active channels.', 1),
  (302, 'cat_yt_monetize', NULL, NULL, 'YouTube Subscribers [Real Active · 30 Days Refill]', 'Default', 8.90, 6.80, 100, 25000, '1 hr 15 mins', 1, 0, 0, 'Natural daily delivery speed (150-300/day) to protect channel standing. Subscriber count must be visible.', 1),
  (401, 'cat_fb_page', NULL, NULL, 'Facebook Page Followers + Likes [Bangladesh & Global Mix]', 'Default', 1.95, 1.40, 100, 100000, '22 mins', 1, 1, 1, 'Works for Classic and New Page Experience profiles. Includes 30-day refill and steady completion.', 1),
  (402, 'cat_fb_page', NULL, NULL, 'Facebook Post Reactions [Mix Like & Love · Fast]', 'Default', 0.85, 0.60, 50, 50000, '9 mins', 0, 1, 0, 'Public posts, photos, and videos supported. Natural blend of Like and Love reactions.', 1),
  (501, 'cat_tg_members', NULL, NULL, 'Telegram Channel Members [Non-Drop · 60 Days Refill]', 'Default', 1.65, 1.18, 100, 200000, '11 mins', 1, 0, 1, 'Public channels and groups supported. Zero drop guarantee for 60 days with instant start.', 1),
  (502, 'cat_tg_members', NULL, NULL, 'Telegram Post Views [Last 1 Post · Instant]', 'Default', 0.12, 0.07, 500, 1000000, '2 mins', 0, 0, 0, 'Instant channel post views to lift engagement ratios immediately after publishing.', 1);

-- Seed Initial Service Updates (Idempotent)
INSERT OR IGNORE INTO announcements (id, title, message, category, service_id, is_active) VALUES
  ('ann_reels_drop', 'Instagram Reels Views Price Drop — $0.14 / 1K', 'Service #104 rate reduced by 22% with instant start under 3 minutes and full Drip-Feed support.', 'Price Drop', 104, 1),
  ('ann_tt_fast', 'TikTok Followers & Views Running at Peak Speed', 'Services #201 and #202 are delivering smoothly with under 5-minute average start times today.', 'Fast Running', 201, 1),
  ('ann_yt_delay', 'YouTube Subscribers Gradual Queue Notice', 'Service #302 is delivering steadily at 150–300/day to keep channels safe; expect up to 90 minutes before start.', 'Notice', 302, 1);
