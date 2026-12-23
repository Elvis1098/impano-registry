export const SCHEMA_VERSION = 1;
export const SCHEMA = `
CREATE TABLE retailers (
  id TEXT PRIMARY KEY, slug TEXT UNIQUE NOT NULL, name TEXT NOT NULL, tagline TEXT NOT NULL DEFAULT '', location TEXT NOT NULL DEFAULT '',
  contact_name TEXT NOT NULL DEFAULT '', phone TEXT, email TEXT, delivery_note TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL CHECK (status IN ('pending','active','suspended')), created_at TEXT NOT NULL);
CREATE TABLE users (
  id TEXT PRIMARY KEY, role TEXT NOT NULL CHECK (role IN ('customer','retailer','admin')), name TEXT NOT NULL,
  email TEXT UNIQUE, phone TEXT UNIQUE, password_hash TEXT NOT NULL, retailer_id TEXT REFERENCES retailers(id),
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','suspended')), created_at TEXT NOT NULL,
  CHECK (email IS NOT NULL OR phone IS NOT NULL), CHECK (role <> 'retailer' OR retailer_id IS NOT NULL));
CREATE TABLE sessions (token_hash TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id), expires_at TEXT NOT NULL, created_at TEXT NOT NULL);
CREATE TABLE products (
  id TEXT PRIMARY KEY, retailer_id TEXT NOT NULL REFERENCES retailers(id), name TEXT NOT NULL, description TEXT NOT NULL DEFAULT '',
  category TEXT NOT NULL, price INTEGER NOT NULL CHECK (price > 0), stock INTEGER NOT NULL CHECK (stock >= 0), image TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','hidden')), created_at TEXT NOT NULL, updated_at TEXT NOT NULL);
CREATE INDEX products_by_retailer ON products(retailer_id);
CREATE INDEX products_by_category ON products(category, status);
CREATE TABLE commission_rules (
  id TEXT PRIMARY KEY, retailer_id TEXT REFERENCES retailers(id), category TEXT, rate_bps INTEGER NOT NULL CHECK (rate_bps BETWEEN 0 AND 5000), created_at TEXT NOT NULL);
CREATE UNIQUE INDEX commission_scope ON commission_rules(ifnull(retailer_id,''), ifnull(category,''));
CREATE TABLE registries (
  id TEXT PRIMARY KEY, slug TEXT UNIQUE NOT NULL, owner_id TEXT NOT NULL REFERENCES users(id), occasion TEXT NOT NULL, title TEXT NOT NULL,
  hosts TEXT NOT NULL, story TEXT NOT NULL DEFAULT '', event_date TEXT, cover TEXT NOT NULL,
  privacy TEXT NOT NULL CHECK (privacy IN ('public','unlisted','private')), access_code TEXT,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','closed','blocked')),
  shortfall TEXT NOT NULL DEFAULT 'top_up' CHECK (shortfall IN ('top_up','refund')),
  delivery_name TEXT NOT NULL DEFAULT '', delivery_phone TEXT NOT NULL DEFAULT '', delivery_area TEXT NOT NULL DEFAULT '', delivery_notes TEXT NOT NULL DEFAULT '',
  views INTEGER NOT NULL DEFAULT 0, shares INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL,
  CHECK (privacy <> 'private' OR access_code IS NOT NULL));
CREATE INDEX registries_by_owner ON registries(owner_id);
CREATE TABLE registry_items (
  id TEXT PRIMARY KEY, registry_id TEXT NOT NULL REFERENCES registries(id), source TEXT NOT NULL CHECK (source IN ('partner','external')),
  product_id TEXT REFERENCES products(id), name TEXT NOT NULL, image TEXT NOT NULL DEFAULT '', price INTEGER NOT NULL CHECK (price > 0),
  url TEXT, seller TEXT NOT NULL DEFAULT '', qty INTEGER NOT NULL DEFAULT 1 CHECK (qty BETWEEN 1 AND 50), priority TEXT NOT NULL DEFAULT 'love',
  group_enabled INTEGER NOT NULL DEFAULT 0, note TEXT NOT NULL DEFAULT '', position INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','removed')), created_at TEXT NOT NULL,
  CHECK ((source = 'partner') = (product_id IS NOT NULL)),
  CHECK (source = 'partner' OR group_enabled = 0));
CREATE INDEX items_by_registry ON registry_items(registry_id, status);
CREATE TABLE orders (
  id TEXT PRIMARY KEY, number TEXT UNIQUE NOT NULL, registry_id TEXT NOT NULL REFERENCES registries(id), item_id TEXT NOT NULL REFERENCES registry_items(id),
  retailer_id TEXT NOT NULL REFERENCES retailers(id), product_id TEXT NOT NULL REFERENCES products(id), is_group INTEGER NOT NULL,
  qty INTEGER NOT NULL, unit_price INTEGER NOT NULL, total INTEGER NOT NULL CHECK (total = qty * unit_price),
  status TEXT NOT NULL, hold_reason TEXT, stock_taken INTEGER NOT NULL DEFAULT 0, commission_bps INTEGER, note TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL, updated_at TEXT NOT NULL);
CREATE INDEX orders_by_item ON orders(item_id, status);
CREATE INDEX orders_by_retailer ON orders(retailer_id, status);
CREATE TABLE order_events (id TEXT PRIMARY KEY, order_id TEXT NOT NULL REFERENCES orders(id), status TEXT NOT NULL, note TEXT NOT NULL DEFAULT '', actor TEXT NOT NULL, created_at TEXT NOT NULL);
CREATE INDEX events_by_order ON order_events(order_id);
CREATE TABLE contributions (
  id TEXT PRIMARY KEY, token TEXT UNIQUE NOT NULL, registry_id TEXT NOT NULL REFERENCES registries(id), item_id TEXT NOT NULL REFERENCES registry_items(id),
  order_id TEXT NOT NULL REFERENCES orders(id), amount INTEGER NOT NULL CHECK (amount > 0), name TEXT NOT NULL, contact TEXT NOT NULL DEFAULT '',
  anonymous INTEGER NOT NULL DEFAULT 0, message TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL CHECK (status IN ('pending','confirmed','failed','expired','refund_due','refunded')),
  hold_until TEXT NOT NULL, thanked_at TEXT, created_at TEXT NOT NULL, confirmed_at TEXT);
CREATE INDEX contributions_by_order ON contributions(order_id, status);
CREATE INDEX contributions_by_registry ON contributions(registry_id);
CREATE TABLE external_claims (
  id TEXT PRIMARY KEY, token TEXT UNIQUE NOT NULL, item_id TEXT NOT NULL REFERENCES registry_items(id), registry_id TEXT NOT NULL REFERENCES registries(id),
  name TEXT NOT NULL, contact TEXT NOT NULL DEFAULT '', anonymous INTEGER NOT NULL DEFAULT 0, message TEXT NOT NULL DEFAULT '', status TEXT NOT NULL CHECK (status IN ('reserved','bought','released')),
  thanked_at TEXT, created_at TEXT NOT NULL);
CREATE TABLE payments (
  id TEXT PRIMARY KEY, contribution_id TEXT NOT NULL REFERENCES contributions(id), provider TEXT NOT NULL, provider_ref TEXT UNIQUE, method TEXT NOT NULL,
  amount INTEGER NOT NULL, currency TEXT NOT NULL DEFAULT 'RWF', status TEXT NOT NULL CHECK (status IN ('initiated','pending','succeeded','failed','expired')),
  payer_hint TEXT NOT NULL DEFAULT '', failure TEXT, created_at TEXT NOT NULL, updated_at TEXT NOT NULL);
CREATE INDEX payments_by_contribution ON payments(contribution_id);
CREATE TABLE payment_events (event_id TEXT PRIMARY KEY, provider TEXT NOT NULL, provider_ref TEXT NOT NULL, type TEXT NOT NULL, received_at TEXT NOT NULL);
CREATE TABLE refunds (
  id TEXT PRIMARY KEY, payment_id TEXT UNIQUE NOT NULL REFERENCES payments(id), contribution_id TEXT NOT NULL REFERENCES contributions(id), order_id TEXT NOT NULL REFERENCES orders(id),
  amount INTEGER NOT NULL, reason TEXT NOT NULL, status TEXT NOT NULL CHECK (status IN ('requested','processing','succeeded','failed')), created_at TEXT NOT NULL, completed_at TEXT);
CREATE TABLE ledger_entries (id INTEGER PRIMARY KEY AUTOINCREMENT, txn TEXT NOT NULL, account TEXT NOT NULL, debit INTEGER NOT NULL DEFAULT 0, credit INTEGER NOT NULL DEFAULT 0, ref TEXT NOT NULL, created_at TEXT NOT NULL, CHECK (debit >= 0 AND credit >= 0 AND (debit = 0) <> (credit = 0)));
CREATE INDEX ledger_by_account ON ledger_entries(account);
CREATE TABLE payouts (id TEXT PRIMARY KEY, retailer_id TEXT NOT NULL REFERENCES retailers(id), amount INTEGER NOT NULL, reference TEXT NOT NULL, created_at TEXT NOT NULL);
CREATE TABLE commission_records (
  id TEXT PRIMARY KEY, order_id TEXT UNIQUE NOT NULL REFERENCES orders(id), retailer_id TEXT NOT NULL REFERENCES retailers(id),
  base INTEGER NOT NULL, rate_bps INTEGER NOT NULL, amount INTEGER NOT NULL, payout_id TEXT REFERENCES payouts(id), created_at TEXT NOT NULL);
CREATE TABLE disputes (
  id TEXT PRIMARY KEY, order_id TEXT NOT NULL REFERENCES orders(id), contribution_id TEXT REFERENCES contributions(id), opened_by TEXT NOT NULL, topic TEXT NOT NULL, details TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open','resolved')), resolution TEXT NOT NULL DEFAULT '', created_at TEXT NOT NULL, resolved_at TEXT);
CREATE TABLE notifications (id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id), title TEXT NOT NULL, body TEXT NOT NULL DEFAULT '', href TEXT NOT NULL DEFAULT '', read_at TEXT, created_at TEXT NOT NULL);
CREATE INDEX notifications_by_user ON notifications(user_id, read_at);
CREATE TABLE audit_log (id TEXT PRIMARY KEY, actor_id TEXT NOT NULL REFERENCES users(id), action TEXT NOT NULL, target TEXT NOT NULL, created_at TEXT NOT NULL);
`;
export function migrate(db: { exec(s: string): void; get<T>(s: string): T | undefined }) {
  const v = db.get<{ user_version: number }>('PRAGMA user_version')?.user_version ?? 0;
  if (v === 0) { db.exec(SCHEMA); db.exec(`PRAGMA user_version = ${SCHEMA_VERSION}`); return true; }
  if (v !== SCHEMA_VERSION) throw new Error(`Database is at schema v${v}; this build expects v${SCHEMA_VERSION}.`);
  return false;
}
