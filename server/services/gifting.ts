/** What a gift costs, what has been given, and taking new gifts without ever selling the same one twice. */
import { HOLD_MINUTES, MIN_CONTRIBUTION, rwf } from '../../shared/domain';
import { AppError, type Env, type Row, conflict, iso, notFound, rid } from '../core/env';
import type { PaymentEvent } from './payment-provider';
import { advance, cancelOrder, requestRefund, setStatus } from './orders';
import { post } from './ledger';
import { notify } from './notify';

export interface ItemView {
  id: string; name: string; image: string; source: 'partner' | 'external'; seller: string; url: string | null; category: string | null; productId: string | null;
  price: number; qty: number; total: number; priority: string; note: string; group: boolean;
  state: 'available' | 'funding' | 'reserved' | 'unavailable' | 'gifted' | 'claimed';
  raised: number; held: number; remaining: number; left: number; gifted: number; givers: number;
  orderStatus: string | null; holdReason: string | null; deliveryNote: string; description: string;
}
const OPEN = ['gift_selected', 'awaiting_contributions'];

/** Releases checkouts nobody finished. Runs before every read that depends on availability. */
export function sweep(e: Env) {
  const now = iso(e);
  const due = e.db.all("SELECT id, order_id FROM contributions WHERE status='pending' AND hold_until < ?", now);
  if (!due.length) return;
  e.db.tx(() => {
    for (const c of due) {
      e.db.run("UPDATE contributions SET status='expired' WHERE id=?", c.id);
      e.db.run("UPDATE payments SET status='expired', updated_at=? WHERE contribution_id=? AND status IN ('initiated','pending')", now, c.id);
      releaseIfEmpty(e, c.order_id);
    }
  });
}
function releaseIfEmpty(e: Env, orderId: string) {
  const o = e.db.get('SELECT * FROM orders WHERE id=?', orderId)!;
  const live = e.db.get<{ n: number }>("SELECT count(*) n FROM contributions WHERE order_id=? AND status IN ('pending','confirmed')", orderId)!.n;
  if (o.status === 'gift_selected' && !live) cancelOrder(e, o.id, 'Checkout wasn’t completed', 'system');
}
const ITEM_SQL = `SELECT i.*, p.price p_price, p.stock, p.status p_status, p.category, p.description p_desc, t.name t_name, t.status t_status, t.delivery_note
  FROM registry_items i LEFT JOIN products p ON p.id=i.product_id LEFT JOIN retailers t ON t.id=p.retailer_id`;
const RANK = "CASE i.priority WHEN 'most' THEN 0 WHEN 'love' THEN 1 ELSE 2 END";

export function listItems(e: Env, registryId: string): ItemView[] {
  sweep(e);
  return e.db.all(`${ITEM_SQL} WHERE i.registry_id=? AND i.status='active' ORDER BY ${RANK}, i.position, i.created_at`, registryId).map((i) => view(e, i));
}
export function getItem(e: Env, registryId: string, id: string) {
  sweep(e);
  const i = e.db.get(`${ITEM_SQL} WHERE i.registry_id=? AND i.id=? AND i.status='active'`, registryId, id);
  if (!i) throw notFound('That gift');
  return view(e, i);
}
function view(e: Env, i: Row): ItemView {
  const base = { id: i.id, name: i.name, image: i.image, source: i.source, url: i.url, category: i.category ?? null, productId: i.product_id, qty: i.qty, priority: i.priority, note: i.note, deliveryNote: i.delivery_note ?? '', description: i.p_desc ?? '' };
  if (i.source === 'external') {
    const c = e.db.get("SELECT status FROM external_claims WHERE item_id=? AND status<>'released'", i.id);
    return { ...base, seller: i.seller, price: i.price, total: i.price * i.qty, group: false, state: c ? 'claimed' : 'available', raised: 0, held: 0, remaining: i.price * i.qty, left: c ? 0 : i.qty, gifted: c?.status === 'bought' ? i.qty : 0, givers: 0, orderStatus: null, holdReason: null };
  }
  const orders = e.db.all("SELECT * FROM orders WHERE item_id=? AND status NOT IN ('cancelled','refunded') ORDER BY created_at DESC", i.id);
  const sums = e.db.all<{ order_id: string; status: string; s: number; n: number }>("SELECT order_id, status, sum(amount) s, count(*) n FROM contributions WHERE item_id=? AND status IN ('pending','confirmed') GROUP BY 1,2", i.id);
  const sum = (o: string, st: string) => sums.find((x) => x.order_id === o && x.status === st);
  const group = !!i.group_enabled && i.qty === 1;
  const g = group ? orders[0] : undefined;
  const raised = g ? sum(g.id, 'confirmed')?.s ?? 0 : 0, held = g ? sum(g.id, 'pending')?.s ?? 0 : 0;
  // The price is fixed by the first person who pays; until then it follows the shop.
  const price = g && raised + held > 0 ? g.unit_price : i.p_price;
  const total = price * i.qty;
  const giftedQ = orders.filter((o) => !OPEN.includes(o.status)).reduce((s, o) => s + o.qty, 0);
  const heldQ = group ? 0 : orders.filter((o) => OPEN.includes(o.status)).reduce((s, o) => s + o.qty, 0);
  const left = Math.max(0, i.qty - giftedQ - heldQ);
  const sellable = i.p_status === 'active' && i.t_status === 'active' && i.stock > 0;
  const remaining = group ? Math.max(0, total - raised - held) : left * price;
  const state: ItemView['state'] = giftedQ >= i.qty ? 'gifted' : !sellable ? 'unavailable' : remaining === 0 ? 'reserved' : raised > 0 ? 'funding' : 'available';
  const last = orders.find((o) => !OPEN.includes(o.status)) ?? orders[0];
  return { ...base, seller: i.t_name, price, total, group, state, raised: group ? raised : giftedQ * price, held, remaining, left: group ? (state === 'gifted' ? 0 : 1) : Math.min(left, i.stock), gifted: giftedQ,
    givers: sums.filter((x) => x.status === 'confirmed').reduce((s, x) => s + x.n, 0), orderStatus: last?.status ?? null, holdReason: last?.hold_reason ?? null };
}

export interface GiftInput { amount?: number; qty: number; name: string; contact: string; anonymous: boolean; message: string; method: string; phone: string }
/** Reserves the gift (or part of it) and opens a payment. The reservation lapses by itself after HOLD_MINUTES. */
export async function startGift(e: Env, reg: Row, itemId: string, g: GiftInput) {
  if (reg.status !== 'active') throw conflict('This registry is no longer taking gifts.');
  sweep(e);
  const made = e.db.tx(() => {
    const it = getItem(e, reg.id, itemId);
    if (it.source !== 'partner') throw conflict('This gift is bought directly from another website.');
    if (it.state === 'gifted') throw conflict('Someone has just given this gift. There are others to choose from.', 'gone');
    if (it.state === 'unavailable') throw conflict('The shop is out of stock right now, so we can’t take payment for this gift.', 'gone');
    if (it.state === 'reserved') throw conflict('Another guest is paying for this right now. If they don’t finish, it opens up again within 15 minutes.', 'held');
    const prod = e.db.get('SELECT * FROM products WHERE id=?', it.productId)!;
    let amount: number, qty = 1, order: Row | undefined;
    if (it.group) {
      amount = g.amount ?? it.remaining;
      const min = Math.min(MIN_CONTRIBUTION, it.remaining);
      if (amount > it.remaining) throw new AppError(422, 'too_much', `Only ${rwf(it.remaining)} is still needed.`, { amount: `Only ${rwf(it.remaining)} is still needed for this gift.` });
      if (amount < min) throw new AppError(422, 'too_little', `The smallest contribution is ${rwf(min)}.`, { amount: `The smallest contribution is ${rwf(min)}.` });
      order = e.db.get("SELECT * FROM orders WHERE item_id=? AND status IN ('gift_selected','awaiting_contributions')", itemId);
    } else {
      qty = g.qty; amount = qty * it.price;
      if (qty > it.left) throw new AppError(422, 'too_many', `Only ${it.left} left to give.`, { qty: `Only ${it.left} left to give.` });
    }
    if (!order) {
      order = { id: `or_${rid()}`, status: 'gift_selected' };
      const n = e.db.get<{ n: number }>('SELECT count(*) n FROM orders')!.n;
      e.db.run(`INSERT INTO orders (id,number,registry_id,item_id,retailer_id,product_id,is_group,qty,unit_price,total,status,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`,
        order.id, `IM-${1001 + n}`, reg.id, itemId, prod.retailer_id, prod.id, it.group ? 1 : 0, qty, it.price, it.price * qty, 'gift_selected', iso(e), iso(e));
      e.db.run('INSERT INTO order_events VALUES (?,?,?,?,?,?)', `ev_${rid()}`, order.id, 'gift_selected', '', 'guest', iso(e));
    }
    const c = { id: `ct_${rid()}`, token: rid(26) }, pay = `py_${rid()}`;
    e.db.run('INSERT INTO contributions (id,token,registry_id,item_id,order_id,amount,name,contact,anonymous,message,status,hold_until,created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)',
      c.id, c.token, reg.id, itemId, order.id, amount, g.name, g.contact, g.anonymous ? 1 : 0, g.message, 'pending', iso(e, HOLD_MINUTES * 60000), iso(e));
    e.db.run('INSERT INTO payments (id,contribution_id,provider,method,amount,status,payer_hint,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?)',
      pay, c.id, e.payments.id, g.method, amount, 'initiated', g.phone ? `•••${g.phone.slice(-3)}` : '', iso(e), iso(e));
    return { ...c, pay, amount, orderId: order.id as string, item: it.name };
  });
  try {
    const ch = await e.payments.createCharge({ reference: made.pay, amount: made.amount, currency: 'RWF', method: g.method, phone: g.phone || undefined, description: made.item });
    e.db.run("UPDATE payments SET provider_ref=?, status='pending', updated_at=? WHERE id=?", ch.providerRef, iso(e), made.pay);
    return { token: made.token, next: ch.next ?? null, providerRef: ch.providerRef };
  } catch {
    e.db.tx(() => {
      e.db.run("UPDATE payments SET status='failed', failure='Provider unavailable', updated_at=? WHERE id=?", iso(e), made.pay);
      e.db.run("UPDATE contributions SET status='failed' WHERE id=?", made.id); releaseIfEmpty(e, made.orderId);
    });
    throw new AppError(502, 'provider_down', 'The payment service didn’t respond. Nothing was charged, so it’s safe to try again.');
  }
}
/** Applies a verified provider event exactly once, however many times it is delivered. */
export function applyPaymentEvent(e: Env, ev: PaymentEvent) {
  e.db.tx(() => {
    if (e.db.get('SELECT 1 FROM payment_events WHERE event_id=?', ev.eventId)) return;
    const p = e.db.get('SELECT * FROM payments WHERE provider_ref=?', ev.providerRef);
    if (!p) throw notFound('That payment');
    if (ev.type === 'succeeded' && ev.amount !== undefined && ev.amount !== p.amount) throw conflict(`Amount mismatch on ${ev.providerRef}: expected ${p.amount}, received ${ev.amount}.`);
    e.db.run('INSERT INTO payment_events VALUES (?,?,?,?,?)', ev.eventId, p.provider, ev.providerRef, ev.type, iso(e));
    if (p.status === 'succeeded') return;
    const c = e.db.get('SELECT * FROM contributions WHERE id=?', p.contribution_id)!;
    if (ev.type === 'failed') {
      if (p.status === 'failed') return;
      e.db.run("UPDATE payments SET status='failed', failure=?, updated_at=? WHERE id=?", ev.reason ?? 'Declined', iso(e), p.id);
      if (c.status === 'pending') { e.db.run("UPDATE contributions SET status='failed' WHERE id=?", c.id); releaseIfEmpty(e, c.order_id); }
      return;
    }
    e.db.run("UPDATE payments SET status='succeeded', failure=NULL, updated_at=? WHERE id=?", iso(e), p.id);
    post(e, p.id, [{ account: 'provider', debit: p.amount }, { account: 'gift_funds', credit: p.amount }]);
    const reg = e.db.get('SELECT * FROM registries WHERE id=?', c.registry_id)!;
    if (c.status !== 'pending' && !reopen(e, c)) {
      requestRefund(e, c, 'Payment arrived after the reservation ended'); return;
    }
    e.db.run("UPDATE contributions SET status='confirmed', confirmed_at=? WHERE id=?", iso(e), c.id);
    const item = e.db.get('SELECT name FROM registry_items WHERE id=?', c.item_id)!;
    notify(e, reg.owner_id, `${c.anonymous ? 'Someone' : c.name} gave ${rwf(c.amount)}`, `Towards ${item.name}`, `/me/r/${reg.id}?tab=thanks`);
    advance(e, c.order_id);
  });
}
/** A late payment still counts if its share of the gift is free. */
function reopen(e: Env, c: Row) {
  const it = e.db.get("SELECT 1 FROM registry_items WHERE id=? AND status='active'", c.item_id) && getItem(e, c.registry_id, c.item_id);
  const o = e.db.get('SELECT * FROM orders WHERE id=?', c.order_id)!;
  if (!it || !['available', 'funding'].includes(it.state)) return false;
  if (o.is_group ? it.remaining < c.amount : it.left < o.qty) return false;
  if (OPEN.includes(o.status)) return true;
  if (o.status !== 'cancelled') return false;
  if (o.is_group && e.db.get("SELECT 1 FROM orders WHERE item_id=? AND status IN ('gift_selected','awaiting_contributions')", c.item_id)) return false;
  if (e.db.get('SELECT 1 FROM refunds WHERE order_id=?', o.id)) return false;
  setStatus(e, o, 'gift_selected', 'system', 'Late payment received');
  return true;
}
