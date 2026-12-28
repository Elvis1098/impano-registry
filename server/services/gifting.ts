/** What a gift costs, what has been given, and taking new gifts without ever selling the same one twice. */
import { HOLD_MINUTES, MIN_CONTRIBUTION, type Preference, rwf } from '../../shared/domain';
import { AppError, type Env, type Row, conflict, iso, notFound, rid } from '../core/env';
import { ChargeRefused, type PaymentEvent } from './payment-provider';
import { ANY, LIVE, allocate, refundAllocation, release, roomLeft, sweepMoney } from './allocations';
import { checkGoalGift, goalReached, goalView, listGoals } from './goals';
import { advance, cancelOrder, finishRefund, setStatus } from './orders';
import { decideBy, unfinished, wouldDecideBy } from './deadline';
import { post } from './ledger';
import { notify, notifyAdmins, tell } from './notify';

export interface ItemView {
  id: string;
  name: string;
  image: string;
  imagePos: string;
  source: 'partner' | 'external' | 'custom';
  seller: string;
  url: string | null;
  category: string | null;
  productId: string | null;
  /** 0 when the owner doesn't know. Only a custom gift can say that. */
  price: number;
  qty: number;
  total: number;
  /** What part-gifts are adding up to right now (one of them, when several were asked for), and everything ever paid towards the gift. */
  share: number;
  given: number;
  priority: string;
  note: string;
  group: boolean;
  state: 'available' | 'funding' | 'reserved' | 'unavailable' | 'gifted' | 'claimed';
  raised: number;
  held: number;
  remaining: number;
  left: number;
  gifted: number;
  givers: number;
  /** Where the pot stands, for a gift no partner shop sells that people may chip in for. */
  pot: { id: string; state: 'open' | 'reached' | 'ended' | 'closed' | 'used'; topped: number } | null;
  /** When a part-paid gift is refunded if it's still short. */
  decideBy: string | null;
  orderStatus: string | null;
  holdReason: string | null;
  deliveryNote: string;
  description: string;
}
const OPEN = ['gift_selected', 'awaiting_contributions'];

/** Releases checkouts nobody finished. Runs before every read that depends on availability. */
export function sweep(e: Env) {
  const now = iso(e);
  const due = e.db.all(
    "SELECT id, order_id FROM contributions WHERE status='pending' AND hold_until < ?",
    now,
  );
  if (!due.length) {
    settleShort(e);
    return sweepMoney(e);
  }
  e.db.tx(() => {
    for (const c of due) {
      letGo(e, c);
    }
    settleShort(e);
    sweepMoney(e);
  });
}
/** Frees what an unfinished checkout was holding. If the payment turns out to arrive after all, applyPaymentEvent counts or refunds it. */
function letGo(e: Env, c: Row) {
  e.db.run("UPDATE contributions SET status='expired' WHERE id=?", c.id);
  e.db.run(
    "UPDATE payments SET status='expired', updated_at=? WHERE contribution_id=? AND status IN ('initiated','pending')",
    iso(e),
    c.id,
  );
  if (c.order_id) releaseIfEmpty(e, c.order_id);
}
/** The guest changed their mind, or wants to start again with another number. */
export function cancelPending(e: Env, token: string) {
  e.db.tx(() => {
    const c = e.db.get('SELECT * FROM contributions WHERE token=?', token);
    if (!c) throw notFound('That payment');
    if (c.status !== 'pending') throw conflict('This payment has already finished.');
    letGo(e, c);
  });
}
const NUDGE_DAYS = 7;
/** Gifts that never reached their price: the owner is reminded a week before, then everyone is refunded, as they were told at checkout. */
function settleShort(e: Env) {
  const idle = e.db.all<{ registry_id: string; due: string }>(
    "SELECT registry_id, substr(min(use_by),1,10) due FROM allocations WHERE kind='waiting' AND status='active' AND use_by<=? GROUP BY 1",
    iso(e, NUDGE_DAYS * 864e5),
  );
  const all = unfinished(e),
    today = iso(e).slice(0, 10),
    soon = iso(e, NUDGE_DAYS * 864e5).slice(0, 10),
    now = all.filter((x) => x.due <= today),
    near = [...idle, ...all].filter((x) => x.due > today && x.due <= soon);
  if (!now.length && !near.length) return;
  e.db.tx(() => {
    for (const id of new Set(near.map((x) => x.registry_id)))
      if (
        e.db.run(
          'UPDATE registries SET nudged_at=? WHERE id=? AND (nudged_at IS NULL OR nudged_at<?)',
          iso(e),
          id,
          iso(e, -30 * 864e5),
        )
      )
        notify(
          e,
          e.db.get('SELECT owner_id FROM registries WHERE id=?', id)!.owner_id,
          'Some money will be sent back in a week',
          'It’s for gifts that are still short, or hasn’t been put towards anything. Until then you can choose what it goes to, or pay the rest of a gift.',
          `/me/r/${id}?tab=money`,
        );
    for (const x of now) {
      if (x.order_id) cancelOrder(e, x.order_id, 'The full price wasn’t reached in time', 'system');
      else
        for (const a of e.db.all(
          "SELECT * FROM allocations WHERE goal_id=? AND status='active' AND payout_id IS NULL",
          x.goal_id,
        ))
          release(e, a, 'The full price wasn’t reached in time', false);
    }
  });
}
function releaseIfEmpty(e: Env, orderId: string) {
  const o = e.db.get('SELECT * FROM orders WHERE id=?', orderId)!;
  const live =
    e.db.get("SELECT 1 FROM contributions WHERE order_id=? AND status='pending'", orderId) ??
    e.db.get(`SELECT 1 FROM allocations WHERE order_id=? AND status IN ${LIVE}`, orderId);
  if (OPEN.includes(o.status) && !live) cancelOrder(e, o.id, 'Checkout wasn’t completed', 'system');
}
const ITEM_SQL = `SELECT i.*, p.price p_price, p.stock, p.status p_status, p.category, p.description p_desc, t.name t_name, t.status t_status, t.delivery_note
  FROM registry_items i LEFT JOIN products p ON p.id=i.product_id LEFT JOIN retailers t ON t.id=p.retailer_id`;
const RANK = "CASE i.priority WHEN 'most' THEN 0 WHEN 'love' THEN 1 ELSE 2 END";

export function listItems(e: Env, registryId: string): ItemView[] {
  sweep(e);
  return e.db
    .all(
      `${ITEM_SQL} WHERE i.registry_id=? AND i.status='active' ORDER BY ${RANK}, i.position, i.created_at`,
      registryId,
    )
    .map((i) => view(e, i));
}
export function getItem(e: Env, registryId: string, id: string) {
  sweep(e);
  const i = e.db.get(`${ITEM_SQL} WHERE i.registry_id=? AND i.id=? AND i.status='active'`, registryId, id);
  if (!i) throw notFound('That gift');
  return view(e, i);
}
function view(e: Env, i: Row): ItemView {
  const base = {
    id: i.id,
    name: i.name,
    image: i.image,
    imagePos: i.image_pos,
    source: i.source,
    url: i.url,
    category: i.category ?? null,
    productId: i.product_id,
    qty: i.qty,
    priority: i.priority,
    note: i.note,
    deliveryNote: i.delivery_note ?? '',
    description: i.about || (i.p_desc ?? ''),
    pot: null,
  };
  if (i.source !== 'partner') {
    // One guest buys it, or several fill a pot. Whichever starts first closes the other.
    const c = e.db.get("SELECT status FROM external_claims WHERE item_id=? AND status<>'released'", i.id),
      g = i.goal_id ? goalView(e, i.registry_id, i.goal_id) : null,
      total = i.price * i.qty,
      raised = g?.raised ?? 0,
      held = g?.held ?? 0;
    const state: ItemView['state'] = c
        ? 'claimed'
        : g && raised && g.state !== 'open'
          ? 'gifted'
          : g && !g.remaining && held
            ? 'reserved'
            : raised
              ? 'funding'
              : 'available',
      left = state === 'available' && !held ? i.qty : 0;
    return {
      ...base,
      seller: i.seller,
      price: i.price,
      total,
      share: total,
      given: raised,
      group: g?.state === 'open' || raised > 0,
      state,
      raised,
      held,
      decideBy: g?.decideBy ?? null,
      remaining: g?.state === 'open' ? g.remaining : 0,
      left,
      gifted: c?.status === 'bought' ? i.qty : 0,
      givers: g?.givers ?? 0,
      pot: g && { id: g.id, state: g.state, topped: g.topped },
      orderStatus: null,
      holdReason: null,
    };
  }
  const orders = e.db.all(
    "SELECT * FROM orders WHERE item_id=? AND status NOT IN ('cancelled','refunded') ORDER BY created_at DESC",
    i.id,
  );
  // Money that has arrived is counted by where it is now; money still being paid, by what it's being paid for.
  const sums = [
    ...e.db.all<{ order_id: string; status: string; s: number; n: number }>(
      `SELECT order_id, 'confirmed' status, sum(amount) s, count(DISTINCT contribution_id) n FROM allocations WHERE item_id=? AND status IN ${LIVE} GROUP BY 1`,
      i.id,
    ),
    ...e.db.all<{ order_id: string; status: string; s: number; n: number }>(
      "SELECT order_id, 'pending' status, sum(amount) s, count(*) n FROM contributions WHERE item_id=? AND status='pending' GROUP BY 1",
      i.id,
    ),
  ];
  const sum = (o: string, st: string) => sums.find((x) => x.order_id === o && x.status === st);
  const open = orders.filter((o) => OPEN.includes(o.status)),
    given = sums.filter((x) => x.status === 'confirmed').reduce((s, x) => s + x.s, 0);
  // Part-gifts gather in one open order at a time. Whole ones, when several were asked for, each get their own.
  const pool = open.find((o) => o.is_group && (sum(o.id, 'confirmed') || sum(o.id, 'pending')));
  const inPool = pool ? (sum(pool.id, 'confirmed')?.s ?? 0) : 0,
    held = pool ? (sum(pool.id, 'pending')?.s ?? 0) : 0;
  const group = !!i.group_enabled || !!pool;
  // The price is fixed by the first person who pays; until then it follows the shop.
  const price = pool ? pool.unit_price : i.p_price,
    total = price * i.qty;
  const giftedQ = orders.filter((o) => !OPEN.includes(o.status)).reduce((s, o) => s + o.qty, 0);
  const left = Math.max(
    0,
    i.qty - giftedQ - open.filter((o) => o === pool || !o.is_group).reduce((s, o) => s + o.qty, 0),
  );
  const sellable = i.p_status === 'active' && i.t_status === 'active' && i.stock > 0;
  const share = pool ? pool.total : price,
    remaining = pool ? Math.max(0, share - inPool - held) : !left ? 0 : group ? price : left * price;
  const state: ItemView['state'] =
    giftedQ >= i.qty
      ? 'gifted'
      : !sellable
        ? 'unavailable'
        : !remaining && !left
          ? 'reserved'
          : inPool > 0
            ? 'funding'
            : 'available';
  const last = orders.find((o) => !OPEN.includes(o.status)) ?? orders[0];
  return {
    ...base,
    seller: i.t_name,
    price,
    total,
    share,
    given,
    group,
    state,
    raised: state === 'gifted' ? given : inPool,
    held,
    decideBy: pool && inPool ? decideBy(e, 'order', pool.id) : null,
    remaining,
    left: Math.min(left, i.stock),
    gifted: giftedQ,
    givers: sums.filter((x) => x.status === 'confirmed').reduce((s, x) => s + x.n, 0),
    orderStatus: last?.status ?? null,
    holdReason: last?.hold_reason ?? null,
  };
}

export interface GiftInput {
  amount?: number;
  expect?: number;
  qty: number;
  name: string;
  contact: string;
  reach: string;
  anonymous: boolean;
  message: string;
  preference: Preference;
  method: string;
  phone: string;
  userId?: string | null;
}
/** The order that contributions to a gift gather in. Opened by whoever puts money there first. */
export function openOrder(e: Env, reg: Row, it: ItemView, qty = 1, parts = true): Row {
  const open =
    parts &&
    e.db.get(
      "SELECT * FROM orders WHERE item_id=? AND is_group=1 AND status IN ('gift_selected','awaiting_contributions')",
      it.id,
    );
  if (open) return open;
  const prod = e.db.get('SELECT * FROM products WHERE id=?', it.productId)!,
    id = `or_${rid()}`,
    n = e.db.get<{ n: number }>('SELECT count(*) n FROM orders')!.n;
  e.db.run(
    `INSERT INTO orders (id,number,registry_id,item_id,retailer_id,product_id,is_group,qty,unit_price,total,status,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`,
    id,
    `IM-${1001 + n}`,
    reg.id,
    it.id,
    prod.retailer_id,
    prod.id,
    parts ? 1 : 0,
    qty,
    it.price,
    it.price * qty,
    'gift_selected',
    iso(e),
    iso(e),
  );
  e.db.run(
    'INSERT INTO order_events VALUES (?,?,?,?,?,?)',
    `ev_${rid()}`,
    id,
    'gift_selected',
    '',
    'guest',
    iso(e),
  );
  return e.db.get('SELECT * FROM orders WHERE id=?', id)!;
}
/** Reserves the gift (or part of it) and opens a payment. The reservation lapses by itself after HOLD_MINUTES. */
export async function startGift(e: Env, reg: Row, itemId: string, g: GiftInput) {
  const pot = getItem(e, reg.id, itemId).pot?.id;
  if (pot)
    return pay(e, reg, g, () => {
      const amount = g.amount ?? goalView(e, reg.id, pot).remaining,
        v = checkGoalGift(e, reg.id, pot, amount);
      if (g.expect !== undefined && g.expect !== amount)
        throw conflict(`This has changed since you opened the page. It’s now ${rwf(amount)}.`, 'changed');
      return { amount, item: null, order: null, goal: pot, what: v.title };
    });
  return pay(e, reg, g, () => {
    const it = getItem(e, reg.id, itemId);
    if (it.source !== 'partner')
      throw conflict('You buy this gift yourself, so there’s nothing to pay here.');
    if (it.state === 'gifted')
      throw conflict('Someone has just given this gift. There are others to choose from.', 'gone');
    if (it.state === 'unavailable')
      throw conflict('The shop is out of stock right now, so we can’t take payment for this gift.', 'gone');
    if (it.state === 'reserved')
      throw conflict(
        'Another guest is paying for this right now. If they don’t finish, it opens up again within 15 minutes.',
        'held',
      );
    let amount: number,
      qty = 1;
    // Someone who names an amount is giving part of one. Otherwise they're giving whole ones, or what's left of a single gift.
    const parts = it.group && (g.amount !== undefined || it.qty === 1);
    if (parts) {
      if (!it.remaining)
        throw conflict(
          'Another guest is paying the last part of this one right now. You can still give a whole one.',
          'held',
        );
      amount = g.amount ?? it.remaining;
      const min = Math.min(MIN_CONTRIBUTION, it.remaining);
      if (amount > it.remaining)
        throw new AppError(422, 'too_much', `Only ${rwf(it.remaining)} is still needed.`, {
          amount: `Only ${rwf(it.remaining)} is still needed for this gift.`,
        });
      if (amount < min)
        throw new AppError(422, 'too_little', `The smallest contribution is ${rwf(min)}.`, {
          amount: `The smallest contribution is ${rwf(min)}.`,
        });
    } else {
      if (g.amount !== undefined)
        throw conflict(`${reg.hosts} would like this one to be given whole.`, 'whole_only');
      qty = g.qty;
      amount = qty * it.price;
      if (qty > it.left)
        throw new AppError(422, 'too_many', `Only ${it.left} left to give.`, {
          qty: `Only ${it.left} left to give.`,
        });
    }
    // Nobody is ever charged a different amount from the one on the button they pressed.
    if (g.expect !== undefined && g.expect !== amount)
      throw conflict(`This has changed since you opened the page. It’s now ${rwf(amount)}.`, 'changed');
    return {
      amount,
      item: itemId,
      order: openOrder(e, reg, it, qty, parts).id as string,
      goal: null,
      what: it.name,
    };
  });
}
/** The same checkout for a goal. There is no order: a goal's money is used later, through a payment the owner asks for. */
export async function startGoalGift(e: Env, reg: Row, goalId: string, g: GiftInput) {
  return pay(e, reg, g, () => {
    const v = checkGoalGift(e, reg.id, goalId, g.amount);
    return { amount: g.amount!, item: null, order: null, goal: goalId, what: v.title };
  });
}
/** Money for the owner to put towards anything here. It waits, is never cash, and goes back by the same date a part-paid gift would. */
export function anyAmount(
  e: Env,
  reg: Row,
  items = listItems(e, reg.id),
  goals = listGoals(e, reg.id, false),
) {
  if (!reg.any_amount || reg.status !== 'active') return null;
  const most = roomLeft(e, reg, items, goals);
  return most < MIN_CONTRIBUTION ? null : { most, by: wouldDecideBy(e, reg.event_date) };
}
export async function startAnyGift(e: Env, reg: Row, g: GiftInput) {
  return pay(e, reg, { ...g, preference: 'flexible' }, () => {
    const x = anyAmount(e, reg),
      amount = g.amount ?? 0;
    if (!x)
      throw conflict(
        'Everything on this list is taken care of, so there’s nothing left for this money to go towards.',
        'gone',
      );
    if (amount < MIN_CONTRIBUTION)
      throw new AppError(422, 'too_little', `The smallest contribution is ${rwf(MIN_CONTRIBUTION)}.`, {
        amount: `The smallest contribution is ${rwf(MIN_CONTRIBUTION)}.`,
      });
    if (amount > x.most)
      throw new AppError(422, 'too_much', `Only ${rwf(x.most)} is still needed.`, {
        amount: `Everything left on the list comes to ${rwf(x.most)}.`,
      });
    return { amount, item: null, order: null, goal: null, what: ANY };
  });
}
async function pay(
  e: Env,
  reg: Row,
  g: GiftInput,
  reserve: () => {
    amount: number;
    item: string | null;
    order: string | null;
    goal: string | null;
    what: string;
  },
) {
  if (reg.status !== 'active') throw conflict('This registry is no longer taking gifts.');
  sweep(e);
  const made = e.db.tx(() => {
    const r = reserve(),
      c = { id: `ct_${rid()}`, token: rid(26) },
      pay = `py_${rid()}`;
    e.db.run(
      'INSERT INTO contributions (id,token,registry_id,item_id,order_id,goal_id,amount,preference,user_id,name,contact,reach,anonymous,message,status,hold_until,created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)',
      c.id,
      c.token,
      reg.id,
      r.item,
      r.order,
      r.goal,
      r.amount,
      g.preference,
      g.userId ?? null,
      g.name,
      g.contact,
      g.reach,
      g.anonymous ? 1 : 0,
      g.message,
      'pending',
      iso(e, HOLD_MINUTES * 60000),
      iso(e),
    );
    e.db.run(
      'INSERT INTO payments (id,contribution_id,provider,method,amount,status,payer_hint,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?)',
      pay,
      c.id,
      e.payments.id,
      g.method,
      r.amount,
      'initiated',
      g.phone ? `•••${g.phone.slice(-3)}` : '',
      iso(e),
      iso(e),
    );
    return { ...c, pay, amount: r.amount, orderId: r.order, item: r.what };
  });
  try {
    const ch = await e.payments.createCharge({
      reference: made.pay,
      amount: made.amount,
      currency: 'RWF',
      method: g.method,
      phone: g.phone || undefined,
      description: made.item,
    });
    e.db.run(
      "UPDATE payments SET provider_ref=?, status='pending', updated_at=? WHERE id=?",
      ch.providerRef,
      iso(e),
      made.pay,
    );
    return { token: made.token, next: ch.next ?? null, providerRef: ch.providerRef };
  } catch (x) {
    // No answer isn't the same as "no": the request may still reach their phone. If that payment arrives, our own reference finds it.
    const refused = x instanceof ChargeRefused;
    e.db.tx(() => {
      e.db.run(
        'UPDATE payments SET status=?, failure=?, updated_at=? WHERE id=?',
        refused ? 'failed' : 'expired',
        refused ? 'Refused by the provider' : 'No answer from the provider',
        iso(e),
        made.pay,
      );
      e.db.run('UPDATE contributions SET status=? WHERE id=?', refused ? 'failed' : 'expired', made.id);
      if (made.orderId) releaseIfEmpty(e, made.orderId);
    });
    throw new AppError(
      502,
      'provider_down',
      refused
        ? 'The payment service refused this payment. Nothing was charged. Check the number, or pay another way.'
        : 'The payment service didn’t answer. If a request appears on your phone, don’t approve it: start again here instead. If you already have, it will be counted or refunded.',
    );
  }
}
/** Applies a verified provider event exactly once, however many times it is delivered. */
export function applyPaymentEvent(e: Env, ev: PaymentEvent) {
  if (e.db.get('SELECT 1 FROM payment_events WHERE event_id=?', ev.eventId)) return;
  const seen = (provider: string) =>
    e.db.run(
      'INSERT INTO payment_events VALUES (?,?,?,?,?)',
      ev.eventId,
      provider,
      ev.providerRef,
      ev.type,
      iso(e),
    );
  if (ev.type === 'refund_succeeded' || ev.type === 'refund_failed') {
    if (!ev.reference || !e.db.get('SELECT 1 FROM refunds WHERE id=?', ev.reference))
      throw notFound('That refund');
    return e.db.tx(() => {
      seen(e.payments.id);
      finishRefund(e, ev.reference!, ev.type === 'refund_succeeded' ? 'succeeded' : 'failed');
    });
  }
  const p =
    e.db.get('SELECT * FROM payments WHERE provider_ref=?', ev.providerRef) ??
    (ev.reference ? e.db.get('SELECT * FROM payments WHERE id=?', ev.reference) : undefined);
  if (!p) throw notFound('That payment');
  if (ev.type === 'succeeded' && ev.amount !== undefined && ev.amount !== p.amount) {
    // Never counted, but never forgotten either: someone's money may be sitting with the provider.
    e.db.tx(() => {
      seen(p.provider);
      e.db.run(
        'UPDATE payments SET failure=?, updated_at=? WHERE id=?',
        `Wrong amount: expected ${rwf(p.amount)}, received ${rwf(ev.amount!)}`,
        iso(e),
        p.id,
      );
      notifyAdmins(
        e,
        `A payment arrived with the wrong amount: ${rwf(ev.amount!)}`,
        `Expected ${rwf(p.amount)}. Check ${ev.providerRef} with the payment provider.`,
        '/admin/payments',
      );
    });
    throw conflict(`Amount mismatch on ${ev.providerRef}: expected ${p.amount}, received ${ev.amount}.`);
  }
  e.db.tx(() => {
    seen(p.provider);
    if (!p.provider_ref) e.db.run('UPDATE payments SET provider_ref=? WHERE id=?', ev.providerRef, p.id);
    if (p.status === 'succeeded') return;
    const c = e.db.get('SELECT * FROM contributions WHERE id=?', p.contribution_id)!;
    if (ev.type === 'failed') {
      if (p.status === 'failed') return;
      e.db.run(
        "UPDATE payments SET status='failed', failure=?, updated_at=? WHERE id=?",
        ev.reason ?? 'Declined',
        iso(e),
        p.id,
      );
      if (c.status === 'pending') {
        e.db.run("UPDATE contributions SET status='failed' WHERE id=?", c.id);
        if (c.order_id) releaseIfEmpty(e, c.order_id);
      }
      return;
    }
    e.db.run("UPDATE payments SET status='succeeded', failure=NULL, updated_at=? WHERE id=?", iso(e), p.id);
    const goal = c.goal_id && e.db.get('SELECT * FROM goals WHERE id=?', c.goal_id);
    post(e, p.id, [
      { account: 'provider', debit: p.amount },
      { account: goal ? 'goal_funds' : c.item_id ? 'gift_funds' : 'waiting_funds', credit: p.amount },
    ]);
    const reg = e.db.get('SELECT * FROM registries WHERE id=?', c.registry_id)!,
      any = !goal && !c.item_id;
    // An order can be cancelled while someone is paying towards it, so a payment that was expected still has to find it open.
    const ok =
      (c.status === 'pending' &&
        (!c.order_id ||
          OPEN.includes(e.db.get('SELECT status FROM orders WHERE id=?', c.order_id)!.status))) ||
      reopen(e, c);
    const a = allocate(e, {
      contribution_id: c.id,
      registry_id: c.registry_id,
      kind: goal ? 'goal' : any ? 'waiting' : 'item',
      item_id: c.item_id,
      order_id: c.order_id,
      goal_id: c.goal_id,
      amount: c.amount,
      use_by: any ? `${wouldDecideBy(e, reg.event_date)}T00:00:00.000Z` : null,
    });
    e.db.run("UPDATE contributions SET status='confirmed', confirmed_at=? WHERE id=?", iso(e), c.id);
    if (!ok) {
      refundAllocation(e, a, 'Payment arrived after the reservation ended');
      tell(
        e,
        c.id,
        'Your payment is being refunded',
        'It arrived after the reservation ended, and this could no longer be given.',
        true,
      );
      return;
    }
    if (any) {
      notify(
        e,
        reg.owner_id,
        `${c.anonymous ? 'Someone' : c.name} gave ${rwf(c.amount)} for you to choose`,
        'Put it towards anything on your list.',
        `/me/r/${reg.id}?tab=money`,
      );
      return;
    }
    notify(
      e,
      reg.owner_id,
      `${c.anonymous ? 'Someone' : c.name} gave ${rwf(c.amount)}`,
      `Towards ${goal ? goal.title : e.db.get('SELECT name FROM registry_items WHERE id=?', c.item_id)!.name}`,
      `/me/r/${reg.id}?tab=thanks`,
    );
    if (goal) goalReached(e, goal.id);
    else advance(e, c.order_id);
  });
}
/** A late payment still counts if its share of the gift is free. */
function reopen(e: Env, c: Row) {
  if (c.goal_id) {
    if (!e.db.get("SELECT 1 FROM goals WHERE id=? AND status='active'", c.goal_id)) return false;
    const g = goalView(e, c.registry_id, c.goal_id);
    return g.state === 'open' && g.remaining >= c.amount;
  }
  if (!c.item_id)
    return e.db.get('SELECT status FROM registries WHERE id=?', c.registry_id)!.status === 'active';
  const it =
    e.db.get("SELECT 1 FROM registry_items WHERE id=? AND status='active'", c.item_id) &&
    getItem(e, c.registry_id, c.item_id);
  const o = e.db.get('SELECT * FROM orders WHERE id=?', c.order_id)!;
  if (!it || !['available', 'funding'].includes(it.state)) return false;
  if (o.is_group ? it.remaining < c.amount : it.left < o.qty) return false;
  if (OPEN.includes(o.status)) return true;
  if (o.status !== 'cancelled') return false;
  if (
    o.is_group &&
    e.db.get(
      "SELECT 1 FROM orders WHERE item_id=? AND is_group=1 AND status IN ('gift_selected','awaiting_contributions')",
      c.item_id,
    )
  )
    return false;
  if (e.db.get('SELECT 1 FROM refunds WHERE order_id=?', o.id)) return false;
  setStatus(e, o, 'gift_selected', 'system', 'Late payment received');
  return true;
}
