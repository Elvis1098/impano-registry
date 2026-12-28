/**
 * Double-entry record of every franc. Accounts:
 *   provider            asset      money the payment provider is holding or has settled
 *   gift_funds          liability  contributions now allocated to gifts not yet delivered
 *   goal_funds          liability  contributions now allocated to goals and not yet paid to anyone
 *   waiting_funds       liability  flexible money whose gift or goal fell through
 *   refunds_due         liability  refunds decided but not yet sent
 *   retailer:<id>       liability  owed to a retailer for delivered orders
 *   commission          income
 * Collecting, allocating, spending and refunding are separate transactions, so moving money between a gift and a goal never looks like
 * buying either. Whether Impano may itself hold these funds is a licensing question; the ledger works the same if a
 * licensed partner holds them and Impano only instructs movements.
 */
import { type Env, conflict, iso, rid } from '../core/env';
type Leg = { account: string; debit?: number; credit?: number };
export function post(e: Env, ref: string, legs: Leg[]) {
  const used = legs.filter((l) => (l.debit ?? 0) + (l.credit ?? 0) > 0);
  const sum = used.reduce((s, l) => s + (l.debit ?? 0) - (l.credit ?? 0), 0);
  if (sum !== 0) throw new Error(`Unbalanced ledger transaction for ${ref}: ${sum}`);
  const txn = rid();
  for (const l of used)
    e.db.run(
      'INSERT INTO ledger_entries (txn,account,debit,credit,ref,created_at) VALUES (?,?,?,?,?,?)',
      txn,
      l.account,
      l.debit ?? 0,
      l.credit ?? 0,
      ref,
      iso(e),
    );
}
/** Credit-positive balance for liabilities and income, debit-positive for the provider asset. */
export function balance(e: Env, account: string) {
  const r = e.db.get<{ b: number }>(
    'SELECT coalesce(sum(credit)-sum(debit),0) b FROM ledger_entries WHERE account=?',
    account,
  )!;
  return account === 'provider' ? -r.b : r.b;
}
export function reconcile(e: Env) {
  const t = e.db.get<{ d: number; c: number }>(
    'SELECT coalesce(sum(debit),0) d, coalesce(sum(credit),0) c FROM ledger_entries',
  )!;
  const collected = e.db.get<{ s: number }>(
    "SELECT coalesce(sum(amount),0) s FROM payments WHERE status='succeeded'",
  )!.s;
  const refunded = e.db.get<{ s: number }>(
    "SELECT coalesce(sum(amount),0) s FROM refunds WHERE status='succeeded'",
  )!.s;
  const paidOut = e.db.get<{ s: number }>('SELECT coalesce(sum(amount),0) s FROM payouts')!.s;
  const paidForGoals = e.db.get<{ s: number }>(
    "SELECT coalesce(sum(amount),0) s FROM goal_payouts WHERE status='paid'",
  )!.s;
  const at = (kind: string) =>
    e.db.get<{ s: number }>(
      "SELECT coalesce(sum(amount),0) s FROM allocations WHERE kind=? AND status='active'",
      kind,
    )!.s;
  const due = e.db.get<{ s: number }>(
    "SELECT coalesce(sum(amount),0) s FROM refunds WHERE status<>'succeeded'",
  )!.s;
  const owed = e.db.get<{ s: number }>(
    "SELECT coalesce(sum(credit)-sum(debit),0) s FROM ledger_entries WHERE account LIKE 'retailer:%'",
  )!.s;
  const provider = balance(e, 'provider'),
    giftFunds = balance(e, 'gift_funds'),
    goalFunds = balance(e, 'goal_funds'),
    waitingFunds = balance(e, 'waiting_funds'),
    refundsDue = balance(e, 'refunds_due'),
    expected = collected - refunded - paidOut - paidForGoals;
  return {
    provider,
    giftFunds,
    goalFunds,
    waitingFunds,
    refundsDue,
    retailersOwed: owed,
    commission: balance(e, 'commission'),
    collected,
    refunded,
    paidOut,
    paidForGoals,
    expected,
    // The ledger must agree with itself, with the provider, and with where every contribution is recorded as being.
    balanced:
      t.d === t.c &&
      provider === expected &&
      giftFunds === at('item') &&
      goalFunds === at('goal') &&
      waitingFunds === at('waiting') &&
      refundsDue === due,
  };
}
/** Pays a retailer everything owed for delivered orders with no open dispute. */
export function recordPayout(e: Env, retailerId: string, reference: string) {
  return e.db.tx(() => {
    const due = payable(e, retailerId);
    if (!due.amount) throw conflict('Nothing is ready to pay out for this retailer.');
    const id = `po_${rid()}`;
    e.db.run('INSERT INTO payouts VALUES (?,?,?,?,?)', id, retailerId, due.amount, reference, iso(e));
    for (const r of due.records) e.db.run('UPDATE commission_records SET payout_id=? WHERE id=?', id, r.id);
    post(e, id, [
      { account: `retailer:${retailerId}`, debit: due.amount },
      { account: 'provider', credit: due.amount },
    ]);
    return { id, amount: due.amount };
  });
}
export function payable(e: Env, retailerId: string) {
  const records = e.db.all<{ id: string; base: number; amount: number }>(
    `SELECT cr.id, cr.base, cr.amount FROM commission_records cr WHERE cr.retailer_id=? AND cr.payout_id IS NULL
     AND NOT EXISTS (SELECT 1 FROM disputes d WHERE d.status='open' AND ((d.contribution_id IS NULL AND d.order_id=cr.order_id)
       OR EXISTS (SELECT 1 FROM allocations a WHERE a.contribution_id=d.contribution_id AND a.order_id=cr.order_id AND a.status IN ('active','spent'))))`,
    retailerId,
  );
  return { records, amount: records.reduce((s, r) => s + r.base - r.amount, 0) };
}
