/** The order state machine. Every status change goes through setStatus so history is complete. */
import { ORDER_STATUS, type OrderStatus, commissionOn, rwf } from '../../shared/domain';
import { type Env, type Row, conflict, iso, notFound, rid } from '../core/env';
import { LIVE, release, settleContribution } from './allocations';
import { rateFor } from './commission';
import { post } from './ledger';
import { notify, notifyAdmins, notifyRetailer } from './notify';

const NEXT: Record<OrderStatus, OrderStatus[]> = {
  gift_selected: ['awaiting_contributions', 'fully_funded', 'cancelled'],
  awaiting_contributions: ['fully_funded', 'cancelled'],
  // Back to collecting when the owner moves some of the money elsewhere before the shop has the order.
  fully_funded: ['awaiting_retailer', 'awaiting_contributions', 'cancelled'],
  awaiting_retailer: ['placed', 'cancelled'],
  placed: ['dispatched', 'cancelled'],
  dispatched: ['delivered', 'cancelled'],
  delivered: ['cancelled'],
  cancelled: ['refunded', 'gift_selected'],
  refunded: [],
};
export const getOrder = (e: Env, id: string) => {
  const o = e.db.get('SELECT * FROM orders WHERE id=?', id);
  if (!o) throw notFound('That order');
  return o;
};
export function setStatus(e: Env, o: Row, status: OrderStatus, actor: string, note = '') {
  const from = o.status as OrderStatus;
  if (!NEXT[from].includes(status))
    throw conflict(
      `An order that is “${ORDER_STATUS[from].label}” can’t move to “${ORDER_STATUS[status].label}”.`,
    );
  e.db.run('UPDATE orders SET status=?, hold_reason=NULL, updated_at=? WHERE id=?', status, iso(e), o.id);
  e.db.run('INSERT INTO order_events VALUES (?,?,?,?,?,?)', `ev_${rid()}`, o.id, status, note, actor, iso(e));
  o.status = status;
}
export const confirmedTotal = (e: Env, orderId: string) =>
  e.db.get<{ s: number }>(
    `SELECT coalesce(sum(amount),0) s FROM allocations WHERE order_id=? AND status IN ${LIVE}`,
    orderId,
  )!.s;

/** Called after money arrives. Being funded is not the same as being bought: stock and address come next. */
export function advance(e: Env, orderId: string) {
  const o = getOrder(e, orderId);
  if (!['gift_selected', 'awaiting_contributions'].includes(o.status)) return;
  if (confirmedTotal(e, o.id) < o.total) {
    if (o.status === 'gift_selected')
      setStatus(e, o, 'awaiting_contributions', 'system', 'First contribution received');
    return;
  }
  setStatus(e, o, 'fully_funded', 'system', 'The full price has been paid');
  tryPlace(e, o.id);
}
/** Sends a funded order to the retailer if stock and a delivery address allow; otherwise records why it is waiting. */
export function tryPlace(e: Env, orderId: string) {
  const o = getOrder(e, orderId);
  if (o.status !== 'fully_funded') return;
  const r = e.db.get('SELECT * FROM registries WHERE id=?', o.registry_id)!;
  if (r.status === 'blocked') return; // Nothing is bought for a registry our team has stopped. Unblocking tries again.
  const p = e.db.get(
    'SELECT p.*, t.status rs FROM products p JOIN retailers t ON t.id=p.retailer_id WHERE p.id=?',
    o.product_id,
  )!;
  const hold =
    !r.delivery_area || !r.delivery_phone ? 'address' : p.stock < o.qty || p.rs !== 'active' ? 'stock' : null;
  if (hold) {
    if (o.hold_reason === hold) return;
    e.db.run('UPDATE orders SET hold_reason=?, updated_at=? WHERE id=?', hold, iso(e), o.id);
    if (hold === 'address')
      notify(
        e,
        r.owner_id,
        `${p.name} is fully funded`,
        'Add a delivery address so the shop can send it.',
        `/me/r/${r.id}?tab=settings`,
      );
    else {
      notify(
        e,
        r.owner_id,
        `${p.name} is fully funded`,
        'The shop is short of stock. We’re sorting it out and will update you.',
        `/me/r/${r.id}`,
      );
      notifyAdmins(e, `${o.number} is funded but out of stock`, p.name, '/admin/orders');
    }
    return;
  }
  e.db.run('UPDATE products SET stock=stock-? WHERE id=?', o.qty, p.id);
  e.db.run(
    'UPDATE orders SET stock_taken=1, commission_bps=? WHERE id=?',
    rateFor(e, o.retailer_id, p.category),
    o.id,
  );
  setStatus(e, o, 'awaiting_retailer', 'system', 'Sent to the shop to confirm');
  notify(
    e,
    r.owner_id,
    `${p.name} is fully funded`,
    'We’ve sent the order to the shop to confirm.',
    `/me/r/${r.id}`,
  );
  notifyRetailer(
    e,
    o.retailer_id,
    `New order ${o.number}`,
    `${o.qty} × ${p.name}, ${rwf(o.total)}`,
    '/retailer/orders',
  );
}
export function retryHeld(e: Env, where: 'product_id' | 'registry_id', id: string) {
  for (const o of e.db.all(
    `SELECT id FROM orders WHERE ${where}=? AND status='fully_funded' ORDER BY created_at`,
    id,
  ))
    tryPlace(e, o.id);
}
export function fulfil(
  e: Env,
  retailerId: string,
  orderId: string,
  action: 'accept' | 'decline' | 'dispatch' | 'deliver',
  note: string,
  actor: string,
) {
  e.db.tx(() => {
    const o = getOrder(e, orderId);
    if (o.retailer_id !== retailerId) throw notFound('That order');
    const r = e.db.get('SELECT owner_id FROM registries WHERE id=?', o.registry_id)!;
    const name = e.db.get<{ name: string }>('SELECT name FROM registry_items WHERE id=?', o.item_id)!.name;
    const href = `/me/r/${o.registry_id}`;
    if (action === 'accept') {
      setStatus(e, o, 'placed', actor, note);
      notify(
        e,
        r.owner_id,
        `${name}: order confirmed`,
        'The shop has it in stock and is preparing it.',
        href,
      );
    }
    if (action === 'dispatch') {
      setStatus(e, o, 'dispatched', actor, note);
      notify(e, r.owner_id, `${name} is on its way`, note, href);
    }
    if (action === 'deliver') {
      setStatus(e, o, 'delivered', actor, note);
      e.db.run(
        "UPDATE allocations SET status='spent', ended_at=? WHERE order_id=? AND status='active'",
        iso(e),
        o.id,
      );
      const c = commissionOn(o.total, o.commission_bps);
      post(e, o.id, [
        { account: 'gift_funds', debit: o.total },
        { account: `retailer:${o.retailer_id}`, credit: o.total - c },
        { account: 'commission', credit: c },
      ]);
      e.db.run(
        'INSERT INTO commission_records VALUES (?,?,?,?,?,?,?,?)',
        `cm_${rid()}`,
        o.id,
        o.retailer_id,
        o.total,
        o.commission_bps,
        c,
        null,
        iso(e),
      );
      notify(
        e,
        r.owner_id,
        `${name} was delivered`,
        'Now’s a good time to say thank you.',
        `/me/r/${o.registry_id}?tab=thanks`,
      );
    }
    if (action === 'decline') {
      if (o.status !== 'awaiting_retailer')
        throw conflict('Only orders you haven’t confirmed yet can be declined.');
      cancelOrder(e, o.id, note || 'The shop could not supply this item', actor, true);
      notifyAdmins(e, `${o.number} was declined`, note, '/admin/orders');
    }
  });
}
/**
 * Cancels at any stage before the shop is paid. Everyone is refunded, except that with `keepFlexible` the people who allowed it
 * have their money set aside for the owner to use on something else here. Call inside a transaction.
 */
export function cancelOrder(e: Env, orderId: string, reason: string, actor: string, keepFlexible = false) {
  const o = getOrder(e, orderId);
  if (o.status === 'delivered') {
    const c = e.db.get('SELECT * FROM commission_records WHERE order_id=?', o.id)!;
    if (c.payout_id)
      throw conflict(
        'The shop has already been paid for this order. Recover the money from them before refunding.',
      );
    post(e, o.id, [
      { account: `retailer:${o.retailer_id}`, debit: c.base - c.amount },
      { account: 'commission', debit: c.amount },
      { account: 'gift_funds', credit: c.base },
    ]);
    e.db.run('DELETE FROM commission_records WHERE id=?', c.id);
    e.db.run(
      "UPDATE allocations SET status='active', ended_at=NULL WHERE order_id=? AND status='spent'",
      o.id,
    );
  } else if (o.stock_taken) e.db.run('UPDATE products SET stock=stock+? WHERE id=?', o.qty, o.product_id);
  e.db.run('UPDATE orders SET stock_taken=0, note=? WHERE id=?', reason, o.id);
  setStatus(e, o, 'cancelled', actor, reason);
  // Anyone still paying is let go. If their money arrives after all, it's treated as late: counted if the gift is still open, refunded if not.
  e.db.run(
    "UPDATE payments SET status='expired', updated_at=? WHERE status IN ('initiated','pending') AND contribution_id IN (SELECT id FROM contributions WHERE order_id=? AND status='pending')",
    iso(e),
    o.id,
  );
  e.db.run("UPDATE contributions SET status='expired' WHERE order_id=? AND status='pending'", o.id);
  const paid = e.db.all("SELECT * FROM allocations WHERE order_id=? AND status='active'", o.id),
    out = { refund: 0, waiting: 0 };
  for (const a of paid) out[release(e, a, reason, keepFlexible)] += a.amount;
  if (paid.length) {
    const r = e.db.get('SELECT owner_id FROM registries WHERE id=?', o.registry_id)!;
    notify(
      e,
      r.owner_id,
      'A gift order was cancelled',
      [
        `${reason}.`,
        out.refund && `${rwf(out.refund)} is being refunded.`,
        out.waiting && `${rwf(out.waiting)} can go towards something else on your registry.`,
      ]
        .filter(Boolean)
        .join(' '),
      `/me/r/${o.registry_id}${out.waiting ? '?tab=money' : ''}`,
    );
  }
}
export async function processRefund(e: Env, id: string) {
  const claimed = e.db.run(
    "UPDATE refunds SET status='processing' WHERE id=? AND status IN ('requested','failed')",
    id,
  );
  if (!claimed) throw conflict('That refund is already processing or complete.');
  const f = e.db.get(
    'SELECT f.*, p.provider_ref FROM refunds f JOIN payments p ON p.id=f.payment_id WHERE f.id=?',
    id,
  )!;
  let status: 'succeeded' | 'processing' | 'failed';
  try {
    status = (await e.payments.refund({ providerRef: f.provider_ref, amount: f.amount, reference: f.id }))
      .status;
  } catch {
    status = 'failed';
  }
  finishRefund(e, id, status);
  return status;
}
/** Records how a refund ended: at once, later from the provider's own message, or by an administrator who checked with them. */
export function finishRefund(e: Env, id: string, status: 'succeeded' | 'processing' | 'failed') {
  e.db.tx(() => {
    const f = e.db.get("SELECT * FROM refunds WHERE id=? AND status='processing'", id);
    if (!f) return;
    e.db.run(
      'UPDATE refunds SET status=?, completed_at=? WHERE id=?',
      status,
      status === 'succeeded' ? iso(e) : null,
      id,
    );
    if (status !== 'succeeded') return;
    e.db.run("UPDATE allocations SET status='refunded', ended_at=? WHERE id=?", iso(e), f.allocation_id);
    settleContribution(e, f.contribution_id);
    post(e, id, [
      { account: 'refunds_due', debit: f.amount },
      { account: 'provider', credit: f.amount },
    ]);
    if (!f.order_id) return;
    const o = getOrder(e, f.order_id);
    const open = e.db.get<{ n: number }>(
      "SELECT count(*) n FROM refunds WHERE order_id=? AND status<>'succeeded'",
      o.id,
    )!.n;
    if (o.status === 'cancelled' && !open)
      setStatus(e, o, 'refunded', 'system', 'Everyone has been refunded');
  });
}
