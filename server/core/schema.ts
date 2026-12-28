export const SCHEMA_VERSION = 5;
/**
 * partner: a product one of our shops sells. external: something on another website, added by its link. custom: anything else, described by the owner.
 * The last two are bought by guests themselves. If the owner lets people chip in, `goal_id` is the pot that money gathers in (a goal of kind 'gift'),
 * because there is no shop here to order from: it's spent through the same checked payment as any other goal.
 */
const ITEMS = `(
  id TEXT PRIMARY KEY, registry_id TEXT NOT NULL REFERENCES registries(id), source TEXT NOT NULL CHECK (source IN ('partner','external','custom')),
  product_id TEXT REFERENCES products(id), name TEXT NOT NULL, about TEXT NOT NULL DEFAULT '', image TEXT NOT NULL DEFAULT '', image_pos TEXT NOT NULL DEFAULT '50 50 1', price INTEGER NOT NULL CHECK (price >= 0),
  url TEXT, seller TEXT NOT NULL DEFAULT '', qty INTEGER NOT NULL DEFAULT 1 CHECK (qty BETWEEN 1 AND 50), priority TEXT NOT NULL DEFAULT 'love',
  group_enabled INTEGER NOT NULL DEFAULT 0, goal_id TEXT UNIQUE REFERENCES goals(id), split_from TEXT, note TEXT NOT NULL DEFAULT '', position INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','removed')), created_at TEXT NOT NULL,
  CHECK ((source = 'partner') = (product_id IS NOT NULL)),
  CHECK (source = 'partner' OR group_enabled = 0), CHECK (source <> 'partner' OR goal_id IS NULL),
  CHECK (source = 'custom' OR price > 0))`; // 0 means the owner doesn't know what it costs
/** Getting back into an account. Until messages can be sent automatically, a person checks each request and sends the link to the contact already on the account. */
const V4_ALSO = `ALTER TABLE goals ADD COLUMN topped INTEGER NOT NULL DEFAULT 0;
CREATE TABLE recoveries (id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id), token_hash TEXT UNIQUE, expires_at TEXT, used_at TEXT, created_at TEXT NOT NULL);`;
const BASE = `
CREATE TABLE retailers (
  id TEXT PRIMARY KEY, slug TEXT UNIQUE NOT NULL, name TEXT NOT NULL, tagline TEXT NOT NULL DEFAULT '', location TEXT NOT NULL DEFAULT '',
  contact_name TEXT NOT NULL DEFAULT '', phone TEXT, email TEXT, delivery_note TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL CHECK (status IN ('pending','active','suspended')), created_at TEXT NOT NULL);
CREATE TABLE users (
  id TEXT PRIMARY KEY, role TEXT NOT NULL CHECK (role IN ('customer','retailer','admin')), name TEXT NOT NULL,
  email TEXT UNIQUE, phone TEXT UNIQUE, password_hash TEXT NOT NULL, photo TEXT NOT NULL DEFAULT '', retailer_id TEXT REFERENCES retailers(id),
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
  hosts TEXT NOT NULL, story TEXT NOT NULL DEFAULT '', event_date TEXT, cover TEXT NOT NULL, cover_pos TEXT NOT NULL DEFAULT '50 50 1',
  privacy TEXT NOT NULL CHECK (privacy IN ('public','unlisted','private')), access_code TEXT,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','closed','blocked')),
  shortfall TEXT NOT NULL DEFAULT 'top_up' CHECK (shortfall IN ('top_up','refund')),
  delivery_name TEXT NOT NULL DEFAULT '', delivery_phone TEXT NOT NULL DEFAULT '', delivery_area TEXT NOT NULL DEFAULT '', delivery_notes TEXT NOT NULL DEFAULT '', handover TEXT NOT NULL DEFAULT '', nudged_at TEXT,
  any_amount INTEGER NOT NULL DEFAULT 0, show_owner INTEGER NOT NULL DEFAULT 0,
  views INTEGER NOT NULL DEFAULT 0, shares INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL,
  CHECK (privacy <> 'private' OR access_code IS NOT NULL));
CREATE INDEX registries_by_owner ON registries(owner_id);
CREATE TABLE registry_items ${ITEMS};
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
CREATE TABLE ledger_entries (id INTEGER PRIMARY KEY AUTOINCREMENT, txn TEXT NOT NULL, account TEXT NOT NULL, debit INTEGER NOT NULL DEFAULT 0, credit INTEGER NOT NULL DEFAULT 0, ref TEXT NOT NULL, created_at TEXT NOT NULL, CHECK (debit >= 0 AND credit >= 0 AND (debit = 0) <> (credit = 0)));
CREATE INDEX ledger_by_account ON ledger_entries(account);
CREATE TABLE payouts (id TEXT PRIMARY KEY, retailer_id TEXT NOT NULL REFERENCES retailers(id), amount INTEGER NOT NULL, reference TEXT NOT NULL, created_at TEXT NOT NULL);
CREATE TABLE commission_records (
  id TEXT PRIMARY KEY, order_id TEXT UNIQUE NOT NULL REFERENCES orders(id), retailer_id TEXT NOT NULL REFERENCES retailers(id),
  base INTEGER NOT NULL, rate_bps INTEGER NOT NULL, amount INTEGER NOT NULL, payout_id TEXT REFERENCES payouts(id), created_at TEXT NOT NULL);
CREATE TABLE notifications (id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id), title TEXT NOT NULL, body TEXT NOT NULL DEFAULT '', href TEXT NOT NULL DEFAULT '', read_at TEXT, created_at TEXT NOT NULL);
CREATE INDEX notifications_by_user ON notifications(user_id, read_at);
CREATE TABLE audit_log (id TEXT PRIMARY KEY, actor_id TEXT NOT NULL REFERENCES users(id), action TEXT NOT NULL, target TEXT NOT NULL, created_at TEXT NOT NULL);
`;
/** Tables whose shape changed in v2. A migration builds them beside the old ones, then swaps. */
const REBUILT = {
  // What someone paid, what it was for, and what they allow. None of these ever change after payment.
  // With neither a gift nor a goal, it was given for the owner to choose (always 'flexible', never cash).
  contributions: `(
  id TEXT PRIMARY KEY, token TEXT UNIQUE NOT NULL, registry_id TEXT NOT NULL REFERENCES registries(id),
  item_id TEXT REFERENCES registry_items(id), order_id TEXT REFERENCES orders(id), goal_id TEXT REFERENCES goals(id),
  amount INTEGER NOT NULL CHECK (amount > 0), preference TEXT NOT NULL CHECK (preference IN ('flexible','specific')),
  user_id TEXT REFERENCES users(id), name TEXT NOT NULL, contact TEXT NOT NULL DEFAULT '', reach TEXT NOT NULL DEFAULT '',
  anonymous INTEGER NOT NULL DEFAULT 0, message TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL CHECK (status IN ('pending','confirmed','failed','expired','refund_due','refunded')),
  hold_until TEXT NOT NULL, thanked_at TEXT, created_at TEXT NOT NULL, confirmed_at TEXT,
  CHECK (goal_id IS NULL OR item_id IS NULL), CHECK ((item_id IS NULL) = (order_id IS NULL)))`,
  refunds: `(
  id TEXT PRIMARY KEY, allocation_id TEXT UNIQUE NOT NULL REFERENCES allocations(id), payment_id TEXT NOT NULL REFERENCES payments(id), contribution_id TEXT NOT NULL REFERENCES contributions(id),
  order_id TEXT REFERENCES orders(id), amount INTEGER NOT NULL CHECK (amount > 0), reason TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('requested','processing','succeeded','failed')), created_at TEXT NOT NULL, completed_at TEXT)`,
  disputes: `(
  id TEXT PRIMARY KEY, order_id TEXT REFERENCES orders(id), goal_id TEXT REFERENCES goals(id), contribution_id TEXT REFERENCES contributions(id), opened_by TEXT NOT NULL, topic TEXT NOT NULL, details TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open','resolved')), resolution TEXT NOT NULL DEFAULT '', created_at TEXT NOT NULL, resolved_at TEXT,
  CHECK (order_id IS NOT NULL OR goal_id IS NOT NULL OR contribution_id IS NOT NULL))`,
};
const V2 = `
CREATE TABLE goals (
  id TEXT PRIMARY KEY, registry_id TEXT NOT NULL REFERENCES registries(id), kind TEXT NOT NULL, title TEXT NOT NULL, why TEXT NOT NULL DEFAULT '',
  target INTEGER NOT NULL CHECK (target > 0), deadline TEXT, image TEXT NOT NULL, image_pos TEXT NOT NULL DEFAULT '50 50 1',
  visibility TEXT NOT NULL DEFAULT 'public' CHECK (visibility IN ('public','private')),
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','closed','removed')), reached_at TEXT, created_at TEXT NOT NULL);
CREATE INDEX goals_by_registry ON goals(registry_id, status);
CREATE TABLE goal_updates (id TEXT PRIMARY KEY, goal_id TEXT NOT NULL REFERENCES goals(id), kind TEXT NOT NULL CHECK (kind IN ('note','change')), body TEXT NOT NULL, created_at TEXT NOT NULL);
CREATE INDEX updates_by_goal ON goal_updates(goal_id);
CREATE TABLE goal_payouts (
  id TEXT PRIMARY KEY, goal_id TEXT NOT NULL REFERENCES goals(id), registry_id TEXT NOT NULL REFERENCES registries(id), amount INTEGER NOT NULL CHECK (amount > 0),
  payee TEXT NOT NULL, purpose TEXT NOT NULL, evidence TEXT NOT NULL, status TEXT NOT NULL CHECK (status IN ('requested','approved','paid','declined')),
  reference TEXT NOT NULL DEFAULT '', note TEXT NOT NULL DEFAULT '', created_at TEXT NOT NULL, decided_at TEXT, paid_at TEXT);
-- Where each franc of a contribution is now. Rows are never edited to a new purpose: they end, and a new row points back to them.
CREATE TABLE allocations (
  id TEXT PRIMARY KEY, contribution_id TEXT NOT NULL REFERENCES contributions(id), registry_id TEXT NOT NULL REFERENCES registries(id),
  kind TEXT NOT NULL CHECK (kind IN ('item','goal','waiting')), item_id TEXT REFERENCES registry_items(id), order_id TEXT REFERENCES orders(id), goal_id TEXT REFERENCES goals(id),
  amount INTEGER NOT NULL CHECK (amount > 0), status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','spent','split','moved','refund_due','refunded')),
  parent_id TEXT REFERENCES allocations(id), reallocation_id TEXT, payout_id TEXT REFERENCES goal_payouts(id), reason TEXT NOT NULL DEFAULT '', use_by TEXT,
  created_at TEXT NOT NULL, ended_at TEXT,
  CHECK ((kind='item') = (order_id IS NOT NULL)), CHECK ((kind='goal') = (goal_id IS NOT NULL)));
CREATE INDEX allocations_by_contribution ON allocations(contribution_id);
CREATE INDEX allocations_by_order ON allocations(order_id, status);
CREATE INDEX allocations_by_goal ON allocations(goal_id, status);
CREATE INDEX allocations_by_registry ON allocations(registry_id, status);
CREATE TABLE reallocations (
  id TEXT PRIMARY KEY, registry_id TEXT NOT NULL REFERENCES registries(id), from_kind TEXT NOT NULL, from_id TEXT NOT NULL, from_name TEXT NOT NULL, to_kind TEXT NOT NULL, to_id TEXT NOT NULL, to_name TEXT NOT NULL,
  reason TEXT NOT NULL DEFAULT '', status TEXT NOT NULL CHECK (status IN ('asking','done','withdrawn')), closes_at TEXT NOT NULL, created_by TEXT NOT NULL REFERENCES users(id), created_at TEXT NOT NULL, closed_at TEXT);
CREATE INDEX reallocations_by_registry ON reallocations(registry_id);
-- One line per person in a reallocation, with the answer they gave (or that none was needed).
CREATE TABLE reallocation_parts (
  id TEXT PRIMARY KEY, reallocation_id TEXT NOT NULL REFERENCES reallocations(id), contribution_id TEXT NOT NULL REFERENCES contributions(id), allocation_id TEXT NOT NULL REFERENCES allocations(id),
  amount INTEGER NOT NULL CHECK (amount > 0), moved INTEGER NOT NULL DEFAULT 0,
  decision TEXT NOT NULL CHECK (decision IN ('pre_agreed','waiting','agreed','kept','refund','no_answer','withdrawn','void')), decided_at TEXT, created_at TEXT NOT NULL);
CREATE INDEX parts_by_reallocation ON reallocation_parts(reallocation_id);
CREATE INDEX parts_by_contribution ON reallocation_parts(contribution_id, decision);
CREATE TABLE notices (id TEXT PRIMARY KEY, contribution_id TEXT NOT NULL REFERENCES contributions(id), title TEXT NOT NULL, body TEXT NOT NULL DEFAULT '', created_at TEXT NOT NULL);
CREATE INDEX notices_by_contribution ON notices(contribution_id);
CREATE TABLE outbox (id TEXT PRIMARY KEY, contribution_id TEXT NOT NULL REFERENCES contributions(id), body TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'waiting' CHECK (status IN ('waiting','sent')), created_at TEXT NOT NULL, sent_at TEXT);
CREATE TABLE photos (id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id), url TEXT NOT NULL, created_at TEXT NOT NULL);
CREATE INDEX photos_by_user ON photos(user_id);
`;
const REBUILT_INDEXES = `
CREATE INDEX contributions_by_order ON contributions(order_id, status);
CREATE INDEX contributions_by_goal ON contributions(goal_id, status);
CREATE INDEX contributions_by_registry ON contributions(registry_id);
CREATE INDEX contributions_by_user ON contributions(user_id);
CREATE INDEX refunds_by_contribution ON refunds(contribution_id);
`;
/** Availability is worked out on every read, so each lookup it makes needs an index. */
const V5_INDEXES = `
CREATE INDEX IF NOT EXISTS contributions_by_hold ON contributions(status, hold_until);
CREATE INDEX IF NOT EXISTS contributions_by_item ON contributions(item_id, status);
CREATE INDEX IF NOT EXISTS allocations_by_item ON allocations(item_id, status);
CREATE INDEX IF NOT EXISTS allocations_waiting ON allocations(kind, status, use_by);
CREATE INDEX IF NOT EXISTS claims_by_item ON external_claims(item_id);
CREATE INDEX IF NOT EXISTS items_by_product ON registry_items(product_id);
`;
export const SCHEMA =
  BASE +
  V2 +
  Object.entries(REBUILT)
    .map(([n, body]) => `CREATE TABLE ${n} ${body};`)
    .join('\n') +
  REBUILT_INDEXES +
  V4_ALSO +
  V5_INDEXES;

/**
 * v1 knew one place for each contribution: the gift it was paid towards. Those people were never asked whether their money
 * could move, so every one of them becomes "specific". Consent is not something a migration can give.
 */
const TO_V2 = `
ALTER TABLE users ADD COLUMN photo TEXT NOT NULL DEFAULT '';
ALTER TABLE registries ADD COLUMN cover_pos TEXT NOT NULL DEFAULT '50 50 1';
${V2}
CREATE TABLE new_contributions ${REBUILT.contributions};
INSERT INTO new_contributions (id,token,registry_id,item_id,order_id,amount,preference,name,contact,reach,anonymous,message,status,hold_until,thanked_at,created_at,confirmed_at)
  SELECT id,token,registry_id,item_id,order_id,amount,'specific',name,contact,contact,anonymous,message,status,hold_until,thanked_at,created_at,confirmed_at FROM contributions;
INSERT INTO allocations (id,contribution_id,registry_id,kind,item_id,order_id,amount,status,created_at)
  SELECT 'al_'||substr(c.id,4), c.id, c.registry_id, 'item', c.item_id, c.order_id, c.amount, CASE WHEN c.status='confirmed' AND o.status='delivered' THEN 'spent' WHEN c.status='confirmed' THEN 'active' ELSE c.status END, coalesce(c.confirmed_at,c.created_at)
  FROM contributions c JOIN orders o ON o.id=c.order_id WHERE c.status IN ('confirmed','refund_due','refunded');
CREATE TABLE new_refunds ${REBUILT.refunds};
INSERT INTO new_refunds SELECT id,'al_'||substr(contribution_id,4),payment_id,contribution_id,order_id,amount,reason,status,created_at,completed_at FROM refunds;
INSERT INTO ledger_entries (txn,account,debit,credit,ref,created_at) SELECT 'v2_'||id,'gift_funds',amount,0,id,created_at FROM refunds WHERE status<>'succeeded';
INSERT INTO ledger_entries (txn,account,debit,credit,ref,created_at) SELECT 'v2_'||id,'refunds_due',0,amount,id,created_at FROM refunds WHERE status<>'succeeded';
CREATE TABLE new_disputes ${REBUILT.disputes};
INSERT INTO new_disputes (id,order_id,contribution_id,opened_by,topic,details,status,resolution,created_at,resolved_at) SELECT id,order_id,contribution_id,opened_by,topic,details,status,resolution,created_at,resolved_at FROM disputes;
${Object.keys(REBUILT)
  .map((n) => `DROP TABLE ${n}; ALTER TABLE new_${n} RENAME TO ${n};`)
  .join('\n')}
${REBUILT_INDEXES}
PRAGMA user_version = 2;
`;
/**
 * v3: any gift can be given in part. Before, only gifts of 100,000 RWF or more (and never several of the same) could be,
 * unless the owner said otherwise. A dearer gift that's switched off was switched off by its owner, so it stays that way.
 * An order that went back to collecting gathers part-gifts too, whoever started it.
 */
const TO_V3 =
  "UPDATE registry_items SET group_enabled=1 WHERE source='partner' AND group_enabled=0 AND (qty>1 OR price<100000);\n  UPDATE orders SET is_group=1 WHERE is_group=0 AND status='awaiting_contributions'";
/** v4: gifts an owner describes themselves, and pots for gifts no partner shop sells. */
const TO_V4 = `
ALTER TABLE registries ADD COLUMN handover TEXT NOT NULL DEFAULT '';
ALTER TABLE registries ADD COLUMN nudged_at TEXT;
${V4_ALSO}
CREATE TABLE new_registry_items ${ITEMS};
INSERT INTO new_registry_items (id,registry_id,source,product_id,name,image,price,url,seller,qty,priority,group_enabled,note,position,status,created_at)
  SELECT id,registry_id,source,product_id,name,image,price,url,seller,qty,priority,group_enabled,note,position,status,created_at FROM registry_items;
DROP TABLE registry_items; ALTER TABLE new_registry_items RENAME TO registry_items;
CREATE INDEX items_by_registry ON registry_items(registry_id, status);
PRAGMA user_version = 4;
`;
/** v5: money given for the owner to choose. Owners of earlier registries haven't been asked about it, or about showing their name, so both start off. */
const TO_V5 = `
ALTER TABLE registries ADD COLUMN any_amount INTEGER NOT NULL DEFAULT 0;
ALTER TABLE registries ADD COLUMN show_owner INTEGER NOT NULL DEFAULT 0;
${(['contributions', 'disputes'] as const).map((n) => `CREATE TABLE new_${n} ${REBUILT[n]}; INSERT INTO new_${n} SELECT * FROM ${n}; DROP TABLE ${n}; ALTER TABLE new_${n} RENAME TO ${n};`).join('\n')}
${REBUILT_INDEXES.replace(/^.*refunds.*$/m, '')}
${V5_INDEXES}
PRAGMA user_version = 5;
`;
export function migrate(db: { exec(s: string): void; get<T>(s: string): T | undefined }) {
  let v = db.get<{ user_version: number }>('PRAGMA user_version')?.user_version ?? 0;
  if (v === 0) {
    db.exec(SCHEMA);
    db.exec(`PRAGMA user_version = ${SCHEMA_VERSION}`);
    return true;
  }
  // Rebuilding a table others point at needs the checks off, so each rebuild proves its references before it's kept.
  const rebuild = (to: number, sql: string) => {
    db.exec('PRAGMA foreign_keys=OFF');
    try {
      db.exec(`BEGIN;${sql}`);
      const bad = db.get('PRAGMA foreign_key_check');
      if (bad) throw new Error(`The upgrade to v${to} left a broken reference.`);
      db.exec('COMMIT');
    } catch (x) {
      try {
        db.exec('ROLLBACK');
      } catch {
        /* already rolled back */
      }
      throw x;
    } finally {
      db.exec('PRAGMA foreign_keys=ON');
    }
    v = to;
  };
  if (v === 1) rebuild(2, TO_V2);
  if (v === 2) {
    db.exec(`BEGIN;${TO_V3};PRAGMA user_version = 3;COMMIT`);
    v = 3;
  }
  if (v === 3) rebuild(4, TO_V4);
  if (v === 4) rebuild(5, TO_V5);
  if (v !== SCHEMA_VERSION)
    throw new Error(`Database is at schema v${v}; this build expects v${SCHEMA_VERSION}.`);
  return false;
}
