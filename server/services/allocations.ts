/**
 * Where each contribution's money is, and moving it.
 *
 * Four things are kept apart on purpose:
 *   contributions   what a person paid, what it was for, and what they allow. Fixed once paid.
 *   allocations     where that money sits now. Rows end and are replaced; they are never re-pointed.
 *   orders/payouts  spending it. An allocation to a gift says nothing about the gift having been bought.
 *   refunds         sending it back.
 *
 * The rule everything here protects: money given as "specific" moves only after the person who gave it says yes.
 */
import { CONSENT_DAYS, WAITING_DAYS, rwf } from '../../shared/domain';
import { AppError, type Env, type Row, conflict, iso, notFound, rid } from '../core/env';
import { type ItemView, getItem, openOrder } from './gifting';
import { type GoalView, goalView, goalReached } from './goals';
import { decideBy } from './deadline';
import { post } from './ledger';
import { notify, tell } from './notify';
import { advance, cancelOrder, confirmedTotal, getOrder, setStatus } from './orders';

export type Spot = { kind: 'item' | 'goal' | 'waiting'; id: string };
/** Money that has arrived and not gone back. "Spent" means the shop delivered, or a goal's payee was paid. */
/** True for money in the pot behind a gift, which counts as a gift wherever gifts and goals are added up. */
export const POT = "EXISTS (SELECT 1 FROM goals pot WHERE pot.id=a.goal_id AND pot.kind='gift')";
/** What money is for when the giver left the choice to the owner. */
export const ANY = 'Anything on the list';
export const LIVE = "('active','spent')";
const FUND = { item: 'gift_funds', goal: 'goal_funds', waiting: 'waiting_funds' } as const;
export const fundOf = (a: Row) => FUND[a.kind as Spot['kind']];

type NewAllocation = {
  contribution_id: string;
  registry_id: string;
  kind: Spot['kind'];
  item_id?: string | null;
  order_id?: string | null;
  goal_id?: string | null;
  amount: number;
  parent_id?: string | null;
  reallocation_id?: string | null;
  reason?: string;
  use_by?: string | null;
  created_at?: string;
};
export function allocate(e: Env, a: NewAllocation): Row {
  const id = `al_${rid()}`;
  e.db.run(
    'INSERT INTO allocations (id,contribution_id,registry_id,kind,item_id,order_id,goal_id,amount,parent_id,reallocation_id,reason,use_by,created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)',
    id,
    a.contribution_id,
    a.registry_id,
    a.kind,
    a.item_id ?? null,
    a.order_id ?? null,
    a.goal_id ?? null,
    a.amount,
    a.parent_id ?? null,
    a.reallocation_id ?? null,
    a.reason ?? '',
    a.use_by ?? null,
    a.created_at ?? iso(e),
  );
  return e.db.get('SELECT * FROM allocations WHERE id=?', id)!;
}
const end = (e: Env, id: string, status: string) =>
  e.db.run('UPDATE allocations SET status=?, ended_at=? WHERE id=?', status, iso(e), id);
/** Returns a row worth exactly `amount`. The rest, if any, stays where it was as its own row. Both keep the original date, because refund dates count from it. */
export function carve(e: Env, a: Row, amount: number): Row {
  if (amount === a.amount) return a;
  if (amount <= 0 || amount > a.amount)
    throw new Error(`Can’t take ${amount} from an allocation of ${a.amount}`);
  end(e, a.id, 'split');
  const child = (n: number) => {
    const x = allocate(e, { ...(a as NewAllocation), amount: n, parent_id: a.id });
    return x;
  };
  child(a.amount - amount);
  return child(amount);
}
/** Where a contribution stands overall, worked out from its parts. */
export function settleContribution(e: Env, id: string) {
  const has = new Set(
    e.db
      .all<{ status: string }>('SELECT DISTINCT status FROM allocations WHERE contribution_id=?', id)
      .map((x) => x.status),
  );
  const status =
    has.has('active') || has.has('spent') ? 'confirmed' : has.has('refund_due') ? 'refund_due' : 'refunded';
  e.db.run('UPDATE contributions SET status=? WHERE id=?', status, id);
}
/** Queues a refund of one allocation. Sending the money is a separate step that an administrator takes. */
export function refundAllocation(e: Env, a: Row, reason: string) {
  const p = e.db.get(
    "SELECT id FROM payments WHERE contribution_id=? AND status='succeeded'",
    a.contribution_id,
  )!;
  end(e, a.id, 'refund_due');
  const id = `rf_${rid()}`;
  e.db.run(
    'INSERT INTO refunds VALUES (?,?,?,?,?,?,?,?,?,?)',
    id,
    a.id,
    p.id,
    a.contribution_id,
    a.order_id,
    a.amount,
    reason,
    'requested',
    iso(e),
    null,
  );
  post(e, id, [
    { account: fundOf(a), debit: a.amount },
    { account: 'refunds_due', credit: a.amount },
  ]);
  settleContribution(e, a.contribution_id);
  fellShort(e, a);
}
/** Money left a goal or a pot. If that takes it below its target again, it hasn't been reached any more. */
function fellShort(e: Env, a: Row) {
  if (a.goal_id)
    e.db.run(
      `UPDATE goals SET reached_at=NULL WHERE id=?1 AND reached_at IS NOT NULL AND target>(SELECT coalesce(sum(amount),0) FROM allocations WHERE goal_id=?1 AND status IN ${LIVE})`,
      a.goal_id,
    );
}
/**
 * What happens to a contribution when the thing it was for falls through. Flexible money can wait for the owner to choose
 * something else, but not for ever; specific money goes back, because that is what the giver was promised.
 */
export function release(e: Env, a: Row, reason: string, keepFlexible: boolean) {
  const c = e.db.get('SELECT preference FROM contributions WHERE id=?', a.contribution_id)!;
  if (!keepFlexible || c.preference !== 'flexible') {
    refundAllocation(e, a, reason);
    tell(e, a.contribution_id, `Your ${rwf(a.amount)} is being refunded`, reason, true);
    return 'refund';
  }
  end(e, a.id, 'moved');
  const w = allocate(e, {
    contribution_id: a.contribution_id,
    registry_id: a.registry_id,
    kind: 'waiting',
    amount: a.amount,
    parent_id: a.id,
    reason,
    use_by: iso(e, WAITING_DAYS * 864e5),
  });
  post(e, w.id, [
    { account: fundOf(a), debit: a.amount },
    { account: 'waiting_funds', credit: a.amount },
  ]);
  fellShort(e, a);
  tell(
    e,
    a.contribution_id,
    `Your ${rwf(a.amount)} is waiting for a new choice`,
    `${reason}. You said it could be used for something else on the registry. If nothing is chosen within ${WAITING_DAYS} days, you’ll be refunded.`,
  );
  return 'waiting';
}

// ---- moving ----------------------------------------------------------------
/** Money that may still move from a place: not spent, not promised to a payee, not with a shop. */
function movableAt(e: Env, registryId: string, from: Spot): Row[] {
  const where =
    from.kind === 'item'
      ? "a.item_id=? AND o.status IN ('awaiting_contributions','fully_funded')"
      : from.kind === 'goal'
        ? 'a.goal_id=? AND a.payout_id IS NULL'
        : "?=''";
  return e.db.all(
    `SELECT a.*, c.preference, c.name, c.anonymous, c.token, EXISTS (SELECT 1 FROM reallocation_parts q WHERE q.allocation_id=a.id AND q.decision='waiting') asked
    FROM allocations a JOIN contributions c ON c.id=a.contribution_id LEFT JOIN orders o ON o.id=a.order_id WHERE a.registry_id=? AND a.kind=? AND a.status='active' AND ${where} ORDER BY c.confirmed_at, a.created_at, a.id`,
    registryId,
    from.kind,
    from.id,
  );
}
interface Place {
  kind: Spot['kind'];
  id: string;
  name: string;
  image: string;
  total: number;
  raised: number;
  remaining: number;
  open: boolean;
  why?: string;
  /** A pot behind a gift, which people know as that gift. */ gift?: boolean;
}
/** A gift or goal as somewhere money can come from or go to. */
function place(e: Env, reg: Row, s: Spot, asTarget: boolean): Place {
  if (s.kind === 'waiting')
    return {
      kind: 'waiting',
      id: '',
      name: 'Money to place',
      image: '',
      total: 0,
      raised: movableAt(e, reg.id, s).reduce((n, a) => n + a.amount, 0),
      remaining: 0,
      open: !asTarget,
    };
  if (s.kind === 'goal') {
    const g = goalView(e, reg.id, s.id);
    const why =
      g.visibility === 'private'
        ? 'Only goals shown on your registry can receive it, so that givers can see where it went.'
        : g.state !== 'open'
          ? g.kind === 'gift'
            ? 'It isn’t collecting money.'
            : 'This goal isn’t collecting.'
          : undefined;
    return {
      kind: 'goal',
      id: g.id,
      name: g.title,
      image: g.image,
      total: g.target,
      raised: g.raised,
      remaining: g.remaining,
      open: !asTarget || !why,
      why,
      gift: g.kind === 'gift',
    };
  }
  const i = getItem(e, reg.id, s.id);
  const why =
    i.source !== 'partner'
      ? 'Guests buy this one themselves.'
      : i.state === 'gifted'
        ? 'It’s already fully funded.'
        : i.state === 'unavailable'
          ? 'The shop is out of stock.'
          : i.state === 'reserved' || !i.remaining
            ? 'A guest is paying for it now.'
            : undefined;
  return {
    kind: 'item',
    id: i.id,
    name: i.name,
    image: i.image,
    total: asTarget ? i.share : i.total,
    raised: asTarget ? i.raised : i.given,
    remaining: i.remaining,
    open: !asTarget || !why,
    why,
  };
}
/**
 * The most that could still be put to use on this registry. "Any amount" money is never taken beyond it, because whatever
 * couldn't be used would only have to be sent back.
 */
export function roomLeft(e: Env, reg: Row, items: ItemView[], goals: GoalView[]) {
  const gifts = items
    .filter((i) => ['available', 'funding'].includes(i.state))
    .reduce(
      (n, i) =>
        n +
        (i.source !== 'partner'
          ? i.remaining
          : i.raised + i.held > 0 && i.group
            ? i.remaining + i.left * i.price
            : i.left * i.price),
      0,
    );
  const open = goals
    .filter((g) => g.state === 'open' && g.visibility === 'public')
    .reduce((n, g) => n + g.remaining, 0);
  const waiting = e.db.get<{ n: number }>(
    "SELECT (SELECT coalesce(sum(amount),0) FROM allocations WHERE registry_id=?1 AND kind='waiting' AND status='active') + (SELECT coalesce(sum(amount),0) FROM contributions WHERE registry_id=?1 AND status='pending' AND item_id IS NULL AND goal_id IS NULL) n",
    reg.id,
  )!.n;
  return Math.max(0, gifts + open - waiting);
}
/** Everything the owner's money page needs: where money is, how much could move, and where it could go. */
export function moneyMap(e: Env, reg: Row) {
  const spots: Spot[] = [
    ...e.db
      .all(
        "SELECT DISTINCT item_id id FROM allocations WHERE registry_id=? AND kind='item' AND status IN ('active','spent')",
        reg.id,
      )
      .map((x) => ({ kind: 'item' as const, id: x.id as string })),
    ...e.db
      .all("SELECT id FROM goals WHERE registry_id=? AND status<>'removed' ORDER BY created_at", reg.id)
      .map((x) => ({ kind: 'goal' as const, id: x.id as string })),
    { kind: 'waiting', id: '' },
  ];
  const total = (sql: string) =>
    e.db.get<{ n: number }>(
      `SELECT coalesce(sum(a.amount),0) n FROM allocations a JOIN contributions c ON c.id=a.contribution_id WHERE a.registry_id=? AND ${sql}`,
      reg.id,
    )!.n;
  const sources = spots
    .map((s) => {
      const p = place(e, reg, s, false),
        can = movableAt(e, reg.id, s),
        sum = (f: (a: Row) => boolean) => can.filter(f).reduce((n, a) => n + a.amount, 0);
      const split = e.db.all<{ preference: string; n: number }>(
        `SELECT c.preference, sum(a.amount) n FROM allocations a JOIN contributions c ON c.id=a.contribution_id WHERE a.registry_id=? AND a.kind=? AND a.status IN ${LIVE} AND ifnull(a.item_id,ifnull(a.goal_id,''))=? GROUP BY 1`,
        reg.id,
        s.kind,
        s.id,
      );
      return {
        ...p,
        flexible: split.find((x) => x.preference === 'flexible')?.n ?? 0,
        specific: split.find((x) => x.preference === 'specific')?.n ?? 0,
        firstTime: s.kind === 'waiting' && can.length > 0 && can.every((a) => !a.reason),
        canMove: sum((a) => a.preference === 'flexible'),
        canAsk: sum((a) => a.preference === 'specific' && !a.asked),
        askPeople: new Set(
          can.filter((a) => a.preference === 'specific' && !a.asked).map((a) => a.contribution_id),
        ).size,
        asked: sum((a) => a.preference === 'specific' && !!a.asked),
      };
    })
    .filter((p) => (p.kind === 'goal' && !p.gift) || p.raised > 0);
  const targets = [
    ...e.db
      .all(
        "SELECT id FROM registry_items WHERE registry_id=? AND status='active' AND source='partner'",
        reg.id,
      )
      .map((x) => place(e, reg, { kind: 'item', id: x.id }, true)),
    ...e.db
      .all(
        "SELECT id FROM goals g WHERE registry_id=? AND (status='active' AND kind<>'gift' OR EXISTS (SELECT 1 FROM registry_items i WHERE i.goal_id=g.id AND i.status='active' AND g.status='active'))",
        reg.id,
      )
      .map((x) => place(e, reg, { kind: 'goal', id: x.id }, true)),
  ];
  const by = e.db.get<{ u: string | null }>(
    "SELECT min(use_by) u FROM allocations WHERE registry_id=? AND kind='waiting' AND status='active'",
    reg.id,
  )!.u;
  return {
    totals: {
      contributed: e.db.get<{ n: number }>(
        "SELECT coalesce(sum(amount),0) n FROM contributions WHERE registry_id=? AND status IN ('confirmed','refund_due','refunded')",
        reg.id,
      )!.n,
      gifts: total(`(a.kind='item' OR ${POT}) AND a.status IN ${LIVE}`),
      goals: total(`a.kind='goal' AND NOT ${POT} AND a.status IN ${LIVE}`),
      waiting: total("a.kind='waiting' AND a.status='active'"),
      refunding: total("a.status='refund_due'"),
      refunded: total("a.status='refunded'"),
      flexible: total(`c.preference='flexible' AND a.status IN ${LIVE}`),
      specific: total(`c.preference='specific' AND a.status IN ${LIVE}`),
      canMove: sources.reduce((n, s) => n + s.canMove, 0),
    },
    waitingUntil: by,
    sources,
    targets: targets.filter((t) => t.open),
    closedTargets: targets.filter((t) => !t.open).map((t) => ({ name: t.name, why: t.why })),
    moves: moves(e, reg.id),
    contributions: ownerContributions(e, reg.id),
  };
}
export interface MoveRequest {
  from: Spot;
  to: Spot;
  amount: number;
  ask: boolean;
  reason: string;
}
/** Works out exactly what a move would do, without doing it. The owner confirms this, not a guess. */
export function planMove(e: Env, reg: Row, m: MoveRequest) {
  if (m.from.kind === m.to.kind && m.from.id === m.to.id) throw conflict('Choose somewhere different.');
  if (m.to.kind === 'waiting') throw conflict('Choose a gift or a goal.');
  const from = place(e, reg, m.from, false),
    to = place(e, reg, m.to, true);
  if (!to.open) throw conflict(to.why ?? 'That can’t receive money right now.', 'closed');
  const can = movableAt(e, reg.id, m.from),
    flex = can.filter((a) => a.preference === 'flexible'),
    spec = can.filter((a) => a.preference === 'specific' && !a.asked);
  const flexible = flex.reduce((n, a) => n + a.amount, 0),
    most = Math.min(flexible, to.remaining);
  if (m.amount > most)
    throw new AppError(422, 'too_much', `You can move up to ${rwf(most)}.`, {
      amount: `You can move up to ${rwf(most)}.`,
    });
  const taking: { a: Row; amount: number }[] = [];
  let left = m.amount;
  for (const a of flex) {
    if (!left) break;
    const n = Math.min(left, a.amount);
    taking.push({ a, amount: n });
    left -= n;
  }
  const asking = m.ask && to.remaining > m.amount ? spec : [];
  if (!m.amount && !asking.length)
    throw conflict(
      flexible || spec.length
        ? 'Choose an amount to move, or ask the people whose money is only for this.'
        : 'There’s nothing here that can move.',
      'nothing',
    );
  const ids = (x: Row[]) => new Set(x.map((a) => a.contribution_id)).size,
    asked = asking.reduce((n, a) => n + a.amount, 0);
  return {
    from,
    to,
    taking,
    asking,
    amount: m.amount,
    flexible,
    most,
    people: ids(taking.map((t) => t.a)),
    askPeople: ids(asking),
    askAmount: asked,
    after: {
      from: from.raised - m.amount,
      to: to.raised + m.amount,
      toRemaining: to.remaining - m.amount,
      ifAllAgree: Math.min(to.total, to.raised + m.amount + asked),
    },
    completes: m.amount > 0 && m.amount === to.remaining,
    /** Changes whenever the figures do, so nobody confirms something they weren't shown. */
    stamp: [from.raised, to.remaining, flexible, asked, m.amount].join('.'),
  };
}
export const showPlan = ({ taking: _t, asking, ...p }: ReturnType<typeof planMove>) => ({
  ...p,
  askNames: asking.map((a) => (a.anonymous ? null : a.name)),
});

/** A move starts a new refund date, so the person is told what it is. */
const by = (e: Env, a: Row) => {
  const d = a.order_id
    ? decideBy(e, 'order', a.order_id)
    : e.db.get("SELECT 1 FROM goals WHERE id=? AND kind='gift'", a.goal_id)
      ? decideBy(e, 'goal', a.goal_id)
      : null;
  return d ? ` If its price isn’t covered by ${d.split('-').reverse().join('/')}, you’ll be refunded.` : '';
};
function shift(e: Env, a: Row, amount: number, to: Spot, reallocationId: string, reason: string) {
  const part = carve(e, a, amount),
    reg = e.db.get('SELECT * FROM registries WHERE id=?', a.registry_id)!;
  end(e, part.id, 'moved');
  const orderId = to.kind === 'item' ? (openOrder(e, reg, getItem(e, reg.id, to.id)).id as string) : null;
  const n = allocate(e, {
    contribution_id: a.contribution_id,
    registry_id: a.registry_id,
    kind: to.kind,
    item_id: to.kind === 'item' ? to.id : null,
    order_id: orderId,
    goal_id: to.kind === 'goal' ? to.id : null,
    amount,
    parent_id: part.id,
    reallocation_id: reallocationId,
    reason,
  });
  post(e, n.id, [
    { account: fundOf(a), debit: amount },
    { account: FUND[to.kind], credit: amount },
  ]);
  fellShort(e, a);
  return n;
}
/** After money leaves an order: it goes back to collecting, or closes if nothing is left. Nobody is refunded by this. */
export function settleOrder(e: Env, orderId: string, emptied = 'Contributions were moved to something else') {
  const o = getOrder(e, orderId);
  if (!['gift_selected', 'awaiting_contributions', 'fully_funded'].includes(o.status)) return;
  const held = e.db.get("SELECT 1 FROM contributions WHERE order_id=? AND status='pending'", o.id),
    total = confirmedTotal(e, o.id);
  if (o.status === 'fully_funded' && total < o.total && total) {
    // Only one part-paid order can gather money at a time. If another is already doing so, what's left here is freed instead.
    if (
      e.db.get(
        "SELECT 1 FROM orders WHERE item_id=? AND id<>? AND is_group=1 AND status IN ('gift_selected','awaiting_contributions')",
        o.item_id,
        o.id,
      )
    ) {
      cancelOrder(e, o.id, 'Some of its money was moved to something else', 'owner', true);
      return;
    }
    setStatus(e, o, 'awaiting_contributions', 'owner', 'Some contributions were moved');
    e.db.run('UPDATE orders SET is_group=1 WHERE id=?', o.id);
  }
  if (!total && !held) cancelOrder(e, o.id, emptied, 'owner');
}
const arrived = (e: Env, to: Spot) => {
  if (to.kind === 'goal') return goalReached(e, to.id);
  const o = e.db.get(
    "SELECT id FROM orders WHERE item_id=? AND is_group=1 AND status IN ('gift_selected','awaiting_contributions')",
    to.id,
  );
  if (o) advance(e, o.id);
};
/** Carries out a confirmed plan: flexible money moves now; for the rest, each person is asked and nothing moves until they agree. */
export function moveMoney(e: Env, reg: Row, m: MoveRequest, stamp: string, userId: string) {
  return e.db.tx(() => {
    const p = planMove(e, reg, m);
    if (p.stamp !== stamp)
      throw conflict(
        'Someone gave while you were deciding, so the figures have changed. Look again before you confirm.',
        'changed',
      );
    const id = `mv_${rid()}`,
      ask = p.asking.length > 0;
    e.db.run(
      'INSERT INTO reallocations VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)',
      id,
      reg.id,
      m.from.kind,
      m.from.id,
      p.from.name,
      m.to.kind,
      m.to.id,
      p.to.name,
      m.reason,
      ask ? 'asking' : 'done',
      iso(e, CONSENT_DAYS * 864e5),
      userId,
      iso(e),
      ask ? null : iso(e),
    );
    // A gift that wasn't open to groups has to be, once part of its price is there.
    if (m.to.kind === 'item') e.db.run('UPDATE registry_items SET group_enabled=1 WHERE id=?', m.to.id);
    const why = m.reason ? ` They wrote: “${m.reason}”` : '';
    for (const t of p.taking) {
      const n = shift(e, t.a, t.amount, m.to, id, m.reason);
      e.db.run(
        'INSERT INTO reallocation_parts VALUES (?,?,?,?,?,?,?,?,?)',
        `rp_${rid()}`,
        id,
        t.a.contribution_id,
        n.id,
        t.amount,
        t.amount,
        'pre_agreed',
        iso(e),
        iso(e),
      );
      tell(
        e,
        t.a.contribution_id,
        `${rwf(t.amount)} of your gift is now for ${p.to.name}`,
        `${reg.hosts} moved it from ${m.from.kind === 'waiting' ? 'money waiting for them to choose' : p.from.name}, as you allowed when you gave.${why}${by(e, n)}`,
        true,
      );
    }
    for (const a of p.asking) {
      e.db.run(
        'INSERT INTO reallocation_parts VALUES (?,?,?,?,?,?,?,?,?)',
        `rp_${rid()}`,
        id,
        a.contribution_id,
        a.id,
        a.amount,
        0,
        'waiting',
        null,
        iso(e),
      );
      tell(
        e,
        a.contribution_id,
        `${reg.hosts} would like to ask you something`,
        `You gave ${rwf(a.amount)} only for ${p.from.name}. They’d like to use it for ${p.to.name} instead.${why} Nothing moves unless you agree.`,
        true,
      );
    }
    if (p.taking.length) {
      if (m.from.kind === 'item')
        for (const o of new Set(p.taking.map((t) => t.a.order_id as string))) settleOrder(e, o);
      logGoalChange(e, m, m.amount, p.from.name, p.to.name);
      arrived(e, m.to);
    }
    return { id, moved: m.amount, asked: p.askPeople };
  });
}
/** Goals keep a public history, so money arriving or leaving is written there too. */
function logGoalChange(e: Env, m: { from: Spot; to: Spot }, amount: number, from: string, to: string) {
  // What a private goal is called is for the people who have its link, not for everyone who can see the other one.
  const open = (s: Spot, name: string) =>
    s.kind === 'goal' && e.db.get("SELECT 1 FROM goals WHERE id=? AND visibility='private'", s.id)
      ? 'another goal'
      : name;
  const add = (goal: string, body: string) =>
    e.db.run('INSERT INTO goal_updates VALUES (?,?,?,?,?)', `gu_${rid()}`, goal, 'change', body, iso(e));
  if (m.from.kind === 'goal') add(m.from.id, `${rwf(amount)} moved to ${open(m.to, to)}`);
  if (m.to.kind === 'goal')
    add(
      m.to.id,
      `${rwf(amount)} moved here from ${m.from.kind === 'waiting' ? 'money that was waiting for a choice' : open(m.from, from)}`,
    );
}
/** The open question for a contribution, if there is one that can still be answered. */
export function openQuestion(e: Env, contributionId: string) {
  return e.db.get(
    `SELECT q.id, q.amount, m.id moveId, m.from_name fromName, m.to_name toName, m.to_kind toKind, m.to_id toId, m.reason, m.closes_at closesAt FROM reallocation_parts q JOIN reallocations m ON m.id=q.reallocation_id
    WHERE q.contribution_id=? AND q.decision='waiting' ORDER BY q.created_at LIMIT 1`,
    contributionId,
  );
}
/** The giver's own answer. Called only with their receipt, which the registry owner never sees. */
export function answer(e: Env, contributionId: string, partId: string, choice: 'agree' | 'keep' | 'refund') {
  return e.db.tx(() => {
    const q = e.db.get(
      "SELECT * FROM reallocation_parts WHERE id=? AND contribution_id=? AND decision='waiting'",
      partId,
      contributionId,
    );
    if (!q) throw conflict('This question has already been answered or withdrawn.', 'answered');
    const m = e.db.get('SELECT * FROM reallocations WHERE id=?', q.reallocation_id)!,
      reg = e.db.get('SELECT * FROM registries WHERE id=?', m.registry_id)!,
      c = e.db.get('SELECT * FROM contributions WHERE id=?', contributionId)!;
    const from: Spot = { kind: m.from_kind, id: m.from_id },
      to: Spot = { kind: m.to_kind, id: m.to_id },
      who = c.anonymous ? 'Someone' : c.name;
    const a = movableAt(e, reg.id, from).find((x) => x.id === q.allocation_id);
    if (!a)
      throw conflict(`This money has already been used for ${m.from_name}, so it can’t move now.`, 'used');
    let moved = 0,
      note: string;
    if (choice === 'agree') {
      const t = place(e, reg, to, true);
      if (t.name !== m.to_name)
        throw conflict(
          `${m.to_name} has since been changed to ${t.name}, so your gift stays where it is.`,
          'changed',
        );
      if (!t.open || !t.remaining)
        throw conflict(`${m.to_name} doesn’t need any more, so your gift stays where it is.`, 'full');
      moved = Math.min(a.amount, t.remaining);
      if (to.kind === 'item') e.db.run('UPDATE registry_items SET group_enabled=1 WHERE id=?', to.id);
      const n = shift(e, a, moved, to, m.id, m.reason);
      e.db.run('UPDATE reallocation_parts SET allocation_id=? WHERE id=?', n.id, q.id);
      note = `${who} agreed to move ${rwf(moved)}`;
      logGoalChange(e, { from, to }, moved, m.from_name, m.to_name);
    } else if (choice === 'refund') {
      refundAllocation(e, a, 'You asked for a refund when plans changed');
      note = `${who} asked for a refund of ${rwf(a.amount)}`;
    } else note = `${who} would rather keep their gift on ${m.from_name}`;
    e.db.run(
      'UPDATE reallocation_parts SET decision=?, moved=?, decided_at=? WHERE id=?',
      { agree: 'agreed', keep: 'kept', refund: 'refund' }[choice],
      moved,
      iso(e),
      q.id,
    );
    if (choice !== 'keep' && a.order_id) settleOrder(e, a.order_id);
    if (moved) arrived(e, to);
    finishMove(e, m.id);
    notify(e, reg.owner_id, note, m.reason, `/me/r/${reg.id}?tab=money`);
    return { moved, amount: a.amount };
  });
}
function finishMove(e: Env, id: string) {
  if (!e.db.get("SELECT 1 FROM reallocation_parts WHERE reallocation_id=? AND decision='waiting'", id))
    e.db.run(
      "UPDATE reallocations SET status='done', closed_at=? WHERE id=? AND status='asking'",
      iso(e),
      id,
    );
}
export function withdraw(e: Env, reg: Row, id: string) {
  e.db.tx(() => {
    if (
      !e.db.run(
        "UPDATE reallocations SET status='withdrawn', closed_at=? WHERE id=? AND registry_id=? AND status='asking'",
        iso(e),
        id,
        reg.id,
      )
    )
      throw conflict('Everyone has already answered.');
    for (const q of e.db.all(
      "SELECT * FROM reallocation_parts WHERE reallocation_id=? AND decision='waiting'",
      id,
    ))
      tell(
        e,
        q.contribution_id,
        'No answer needed any more',
        `${reg.hosts} withdrew their question. Your gift stays where it was.`,
      );
    e.db.run(
      "UPDATE reallocation_parts SET decision='withdrawn', decided_at=? WHERE reallocation_id=? AND decision='waiting'",
      iso(e),
      id,
    );
  });
}
/** Time passing: silence means no, questions about money that's gone are closed, and money without a purpose goes back. */
export function sweepMoney(e: Env) {
  const now = iso(e);
  const late = e.db.all(
    `SELECT q.id, q.reallocation_id, q.contribution_id, m.closes_at<=?1 out_of_time, m.from_name FROM reallocation_parts q JOIN reallocations m ON m.id=q.reallocation_id JOIN allocations a ON a.id=q.allocation_id LEFT JOIN orders o ON o.id=a.order_id
    WHERE q.decision='waiting' AND (m.closes_at<=?1 OR a.status<>'active' OR a.payout_id IS NOT NULL OR (a.kind='item' AND o.status NOT IN ('awaiting_contributions','fully_funded')))`,
    now,
  );
  const due = e.db.all(
    "SELECT * FROM allocations WHERE kind='waiting' AND status='active' AND use_by<=?",
    now,
  );
  if (!late.length && !due.length) return;
  e.db.tx(() => {
    for (const q of late) {
      e.db.run(
        'UPDATE reallocation_parts SET decision=?, decided_at=? WHERE id=?',
        q.out_of_time ? 'no_answer' : 'void',
        now,
        q.id,
      );
      if (q.out_of_time)
        tell(
          e,
          q.contribution_id,
          'Your gift stays where it is',
          `You didn’t answer in time, so nothing has moved from ${q.from_name}.`,
        );
      finishMove(e, q.reallocation_id);
    }
    for (const a of due) release(e, a, 'Nothing was chosen in time', false);
  });
}

// ---- history ---------------------------------------------------------------
function moves(e: Env, registryId: string) {
  return e.db
    .all('SELECT * FROM reallocations WHERE registry_id=? ORDER BY created_at DESC', registryId)
    .map((m) => ({
      id: m.id,
      from: m.from_name,
      to: m.to_name,
      reason: m.reason,
      status: m.status,
      at: m.created_at,
      closesAt: m.closes_at,
      parts: e.db
        .all(
          'SELECT q.id,q.amount,q.moved,q.decision,q.decided_at at,c.name,c.anonymous FROM reallocation_parts q JOIN contributions c ON c.id=q.contribution_id WHERE q.reallocation_id=? ORDER BY q.created_at,q.id',
          m.id,
        )
        .map(({ anonymous, ...q }) => ({ ...q, name: anonymous ? null : q.name })),
    }));
}
/** Where the money from one contribution is now, in plain terms. */
export function whereabouts(e: Env, contributionId: string) {
  return e.db.all(
    `SELECT a.kind, a.status, a.amount, a.use_by useBy, a.item_id itemId, a.goal_id goalId, g.kind='gift' pot, coalesce(i.name,g.title,CASE WHEN a.reason='' THEN 'Waiting for them to choose' ELSE 'Waiting for a new choice' END) name, o.status orderStatus, o.number orderNumber, y.status payoutStatus, y.payee
    FROM allocations a LEFT JOIN registry_items i ON i.id=a.item_id LEFT JOIN goals g ON g.id=a.goal_id LEFT JOIN orders o ON o.id=a.order_id LEFT JOIN goal_payouts y ON y.id=a.payout_id
    WHERE a.contribution_id=? AND a.status NOT IN ('split','moved') ORDER BY a.created_at`,
    contributionId,
  );
}
/** The complete story of one contribution, oldest first. The same record is shown to the giver and to administrators. */
export function trace(e: Env, contributionId: string) {
  const c = e.db.get(
    `SELECT c.*, coalesce(i.name,g.title,'${ANY}') purpose FROM contributions c LEFT JOIN registry_items i ON i.id=c.item_id LEFT JOIN goals g ON g.id=c.goal_id WHERE c.id=?`,
    contributionId,
  );
  if (!c) throw notFound('That contribution');
  const out: { at: string; type: string; text: string; amount: number }[] = [],
    add = (at: string, type: string, text: string, amount: number) => out.push({ at, type, text, amount });
  if (c.confirmed_at || ['refund_due', 'refunded'].includes(c.status))
    add(
      c.confirmed_at ?? c.created_at,
      'paid',
      !c.item_id && !c.goal_id
        ? 'Paid, for them to choose what it helps with. Never as cash'
        : `Paid towards ${c.purpose}. ${c.preference === 'flexible' ? 'May be used for something else on the registry' : `Only for ${c.purpose}`}`,
      c.amount,
    );
  for (const a of e.db.all(
    `SELECT a.*, coalesce(i.name,g.title) name FROM allocations a LEFT JOIN registry_items i ON i.id=a.item_id LEFT JOIN goals g ON g.id=a.goal_id WHERE a.contribution_id=? AND a.parent_id IS NOT NULL`,
    contributionId,
  )) {
    const parent = e.db.get('SELECT status FROM allocations WHERE id=?', a.parent_id)!;
    if (parent.status === 'split') continue;
    add(
      a.created_at,
      'moved',
      a.kind === 'waiting'
        ? `Set aside until something else is chosen: ${a.reason}`
        : `Moved to ${a.name}${a.reason ? `: ${a.reason}` : ''}`,
      a.amount,
    );
  }
  for (const q of e.db.all(
    "SELECT q.*, m.to_name, m.from_name FROM reallocation_parts q JOIN reallocations m ON m.id=q.reallocation_id WHERE q.contribution_id=? AND q.decision<>'pre_agreed'",
    contributionId,
  )) {
    add(q.created_at, 'asked', `Asked whether it could move from ${q.from_name} to ${q.to_name}`, q.amount);
    const said = {
      agreed: 'Agreed to the move',
      kept: 'Chose to keep it where it was',
      refund: 'Asked for a refund instead',
      no_answer: 'No answer in time, so nothing moved',
      withdrawn: 'The question was withdrawn',
      void: 'The money was used before an answer came',
    }[q.decision as string];
    if (said) add(q.decided_at, 'answer', said, q.decision === 'agreed' ? q.moved : q.amount);
  }
  for (const s of e.db.all(
    "SELECT a.amount, a.ended_at, a.kind, o.number, i.name, y.payee, y.purpose, y.paid_at FROM allocations a LEFT JOIN orders o ON o.id=a.order_id LEFT JOIN registry_items i ON i.id=a.item_id LEFT JOIN goal_payouts y ON y.id=a.payout_id WHERE a.contribution_id=? AND a.status='spent'",
    contributionId,
  ))
    add(
      s.ended_at ?? s.paid_at,
      'spent',
      s.kind === 'goal' ? `Paid to ${s.payee} for ${s.purpose}` : `${s.name} was delivered (${s.number})`,
      s.amount,
    );
  for (const f of e.db.all('SELECT * FROM refunds WHERE contribution_id=?', contributionId)) {
    add(f.created_at, 'refund_due', `Refund due: ${f.reason}`, f.amount);
    if (f.completed_at) add(f.completed_at, 'refunded', 'Refund sent', f.amount);
  }
  const rank = ['paid', 'asked', 'answer', 'moved', 'spent', 'refund_due', 'refunded'];
  return out.sort((x, y) => x.at.localeCompare(y.at) || rank.indexOf(x.type) - rank.indexOf(y.type));
}
function ownerContributions(e: Env, registryId: string) {
  return e.db
    .all(
      `SELECT c.id, c.name, c.anonymous, c.amount, c.preference, c.status, c.confirmed_at at, coalesce(i.name,g.title,'${ANY}') purpose FROM contributions c LEFT JOIN registry_items i ON i.id=c.item_id LEFT JOIN goals g ON g.id=c.goal_id
    WHERE c.registry_id=? AND c.status IN ('confirmed','refund_due','refunded') ORDER BY c.confirmed_at DESC, c.created_at DESC`,
      registryId,
    )
    .map(({ anonymous, ...c }) => ({
      ...c,
      name: anonymous ? null : c.name,
      now: whereabouts(e, c.id).map((w) => ({
        kind: w.kind,
        name: w.name,
        amount: w.amount,
        status: w.status,
        orderStatus: w.orderStatus,
        payoutStatus: w.payoutStatus,
      })),
    }));
}
