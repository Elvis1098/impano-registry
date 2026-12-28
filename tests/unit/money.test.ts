import assert from 'node:assert/strict';
import { test } from 'node:test';
import { migrate } from '../../server/core/schema';
import { openSqlite } from '../../server/node/sqlite';
import { reconcile } from '../../server/services/ledger';
import { sweep } from '../../server/services/gifting';
import { MIN, world } from './helpers';
import { V1 } from './schema-v1';
type W = Awaited<ReturnType<typeof world>>;
const DAY = 1440 * MIN,
  F = 'alines-fellowship';
const rid = (w: W, slug = w.slug) =>
  w.env.db.get('SELECT id FROM registries WHERE slug=?', slug)!.id as string;
const laptopFor = async (w: W) => (await w.reg()).items.find((i: any) => i.name.includes('laptop'));
/** Every franc paid must be accounted for exactly once, and the ledger must agree. */
const sound = (w: W) => {
  const r = reconcile(w.env);
  assert.ok(r.balanced, JSON.stringify(r));
  assert.deepEqual(
    w.env.db.all(
      "SELECT c.id FROM contributions c WHERE c.status IN ('confirmed','refund_due','refunded') AND c.amount<>(SELECT coalesce(sum(a.amount),0) FROM allocations a WHERE a.contribution_id=c.id AND a.status NOT IN ('split','moved'))",
    ),
    [],
  );
  assert.deepEqual(
    w.env.db.all(
      "SELECT a.id FROM allocations a JOIN contributions c ON c.id=a.contribution_id WHERE c.preference='specific' AND a.reallocation_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM reallocation_parts q WHERE q.reallocation_id=a.reallocation_id AND q.contribution_id=c.id AND q.decision='agreed')",
    ),
    [],
    'specific money never moves without a yes',
  );
  assert.deepEqual(
    w.env.db.all(
      "SELECT o.id FROM orders o WHERE o.total < (SELECT coalesce(sum(a.amount),0) FROM allocations a WHERE a.order_id=o.id AND a.status IN ('active','spent'))",
    ),
    [],
    'no order holds more than its price',
  );
  assert.deepEqual(
    w.env.db.all(
      "SELECT o.item_id FROM orders o WHERE o.status IN ('gift_selected','awaiting_contributions') AND o.is_group=1 GROUP BY 1 HAVING count(*)>1",
    ),
    [],
    'part-gifts gather in one place at a time',
  );
  assert.deepEqual(
    w.env.db.all(
      "SELECT i.id FROM registry_items i WHERE i.qty < (SELECT coalesce(sum(o.qty),0) FROM orders o WHERE o.item_id=i.id AND o.status NOT IN ('cancelled','refunded'))",
    ),
    [],
    'never more than was asked for',
  );
};
const stay = (w: W) => w.env.db.run("UPDATE sessions SET expires_at='2099-01-01T00:00:00.000Z'");
const mover = async (w: W, slug = w.slug) => {
  const me = await w.login('aline');
  stay(w);
  const base = `/me/registries/${rid(w, slug)}`;
  return {
    me,
    base,
    money: async () => (await me('GET', `${base}/money`)).body,
    plan: (b: object) => me('POST', `${base}/moves/preview`, b),
    go: async (b: object) => {
      const p = await me('POST', `${base}/moves/preview`, b);
      if (p.status !== 200) return p;
      return me('POST', `${base}/moves`, { ...b, stamp: p.body.stamp });
    },
  };
};

test('a giver has to say what should happen if plans change', async () => {
  const w = await world();
  assert.equal(
    (await w.give('Double-door fridge', { amount: 5000, preference: undefined })).body.error.fields
      .preference,
    'Choose what should happen if plans change.',
  );
  assert.equal((await w.giveGoal(F, 'My flight', 5000, { preference: undefined })).status, 422);
});
test('a goal takes any amount up to its target, tells the owner, and is never treated as a purchase', async () => {
  const w = await world(),
    orders = () => w.env.db.get('SELECT count(*) n FROM orders')!.n,
    n = orders();
  assert.equal((await w.giveGoal(F, 'My flight', 100)).status, 422);
  assert.equal(
    (await w.giveGoal(F, 'My flight', 350_001)).body.error.fields.amount,
    'Only 350,000 RWF is still needed.',
  );
  const g = await w.giveGoal(F, 'My flight', 350_000);
  assert.equal(g.status, 201);
  assert.equal((await w.giveGoal(F, 'My flight', 500)).status, 409, 'the rest is held while someone pays');
  await w.settle(g.body.next);
  const v = await w.goalOf(F, 'My flight');
  assert.deepEqual([v.raised, v.remaining, v.state, v.spent], [1_000_000, 0, 'reached', 0]);
  assert.equal((await w.giveGoal(F, 'My flight', 500)).status, 409);
  assert.equal(orders(), n);
  assert.ok(w.env.db.get("SELECT 1 FROM notifications WHERE title LIKE 'My flight to Accra: you%'"));
  sound(w);
});
test('a private goal opens only with its own link and can’t receive moved money', async () => {
  const w = await world(),
    m = await mover(w),
    made = await m.me('POST', `${m.base}/goals`, {
      kind: 'study',
      title: 'School fees',
      why: '',
      target: 90_000,
      visibility: 'private',
    });
  assert.equal(made.status, 201);
  assert.ok(!(await w.reg()).goals.some((g: any) => g.title === 'School fees'));
  assert.equal((await w.guest('GET', `/r/${w.slug}/goals/${made.body.id}`)).status, 200);
  assert.equal((await w.guest('GET', `/r/${F}/goals/${made.body.id}`)).status, 404);
  const g = await w.guest('POST', `/r/${w.slug}/goals/${made.body.id}/give`, {
    name: 'Kind friend',
    amount: 5000,
    preference: 'flexible',
    method: 'card',
    message: 'Our secret',
  });
  await w.settle(g.body.next);
  assert.ok(!JSON.stringify(await w.reg()).includes('Our secret'));
  const fridge = await w.item('Double-door fridge');
  assert.equal(
    (
      await m.plan({
        from: { kind: 'item', id: fridge.id },
        to: { kind: 'goal', id: made.body.id },
        amount: 1000,
      })
    ).status,
    409,
  );
});
test('what a goal is for is fixed once someone has given; changes to its target are announced', async () => {
  const w = await world(),
    m = await mover(w, F),
    g = await w.goalOf(F, 'My flight'),
    p = `${m.base}/goals/${g.id}`;
  assert.equal((await m.me('PATCH', p, { title: 'A new phone' })).status, 422);
  assert.equal((await m.me('PATCH', p, { target: 600_000 })).status, 422);
  assert.equal((await m.me('PATCH', p, { visibility: 'private' })).status, 409);
  const r = await m.me('PATCH', p, { target: 1_100_000 });
  assert.equal(r.status, 200);
  assert.match(r.body.updates[0].body, /1,000,000 RWF to 1,100,000 RWF/);
  assert.equal(w.env.db.get("SELECT count(*) n FROM notices WHERE body LIKE 'The target changed%'")!.n, 6);
});
test('fridge to laptop: flexible money moves, specific money is only asked about', async () => {
  const w = await world(),
    m = await mover(w),
    fridge = await w.item('Double-door fridge'),
    laptop = await laptopFor(w),
    b = {
      from: { kind: 'item', id: fridge.id },
      to: { kind: 'item', id: laptop.id },
      amount: 500_000,
      ask: true,
      reason: 'We found a fridge',
    };
  assert.equal(
    (await m.plan({ ...b, amount: 500_001 })).body.error.fields.amount,
    'You can move up to 500,000 RWF.',
  );
  const p = (await m.plan(b)).body;
  assert.deepEqual(
    [p.people, p.askPeople, p.askAmount, p.after.from, p.after.to, p.after.ifAllAgree],
    [2, 2, 150_000, 150_000, 500_000, 650_000],
  );
  assert.ok(!('taking' in p) && !JSON.stringify(p).includes('token'));
  assert.ok(p.askNames.includes(null), 'someone who gave anonymously stays anonymous');
  assert.equal((await w.item('Double-door fridge')).raised, 650_000, 'looking changes nothing');
  assert.equal((await m.go(b)).status, 201);
  assert.equal((await w.item('Double-door fridge')).raised, 150_000);
  const l = await laptopFor(w);
  assert.deepEqual([l.raised, l.state], [500_000, 'funding']);
  assert.equal(
    w.env.db.get('SELECT status FROM orders WHERE item_id=?', l.id)!.status,
    'awaiting_contributions',
    'moved money is not a purchase',
  );
  sound(w);
  const token = w.env.db.get("SELECT token FROM contributions WHERE name='Divine'")!.token,
    r = (await w.guest('GET', `/receipts/${token}`)).body;
  assert.equal(r.question.toName, laptop.name);
  assert.equal(r.preference, 'specific');
  assert.equal(
    (await w.guest('POST', `/receipts/${token}/answer`, { question: r.question.id, choice: 'agree' })).body
      .moved,
    100_000,
  );
  assert.equal(
    (await w.guest('POST', `/receipts/${token}/answer`, { question: r.question.id, choice: 'refund' }))
      .status,
    409,
  );
  const after = (await w.guest('GET', `/receipts/${token}`)).body;
  assert.equal(after.where[0].name, laptop.name);
  assert.deepEqual(
    after.history.map((h: any) => h.type),
    ['paid', 'asked', 'answer', 'moved'],
  );
  assert.match(after.history[0].text, /Paid towards Double-door/);
  sound(w);
});
test('figures that changed since the preview are never acted on', async () => {
  const w = await world(),
    m = await mover(w),
    from = { kind: 'item', id: (await w.item('Double-door fridge')).id },
    to = { kind: 'goal', id: (await w.goalOf(w.slug, 'Four nights')).id },
    b = { from, to, amount: 10_000 },
    p = (await m.plan(b)).body;
  const g = await w.give('Double-door fridge', { amount: 5000 });
  await w.settle(g.body.next);
  const r = await m.me('POST', `${m.base}/moves`, { ...b, stamp: p.stamp });
  assert.equal(r.status, 409);
  assert.equal(r.body.error.code, 'changed');
  assert.equal((await w.goalOf(w.slug, 'Four nights')).raised, 210_000);
});
test('keeping, refunding and not answering all respect the giver', async () => {
  const w = await world(),
    m = await mover(w),
    fridge = await w.item('Double-door fridge'),
    t = (n: string) =>
      w.env.db.get('SELECT token FROM contributions WHERE name=? AND item_id=?', n, fridge.id)!
        .token as string,
    b = {
      from: { kind: 'item', id: fridge.id },
      to: { kind: 'goal', id: (await w.goalOf(w.slug, 'Four nights')).id },
      amount: 0,
      ask: true,
    };
  assert.equal((await m.go(b)).body.asked, 2);
  assert.equal((await m.go(b)).status, 409, 'nobody is asked twice at once');
  const q = async (n: string) => (await w.guest('GET', `/receipts/${t(n)}`)).body.question;
  await w.guest('POST', `/receipts/${t('Divine')}/answer`, {
    question: (await q('Divine')).id,
    choice: 'refund',
  });
  assert.equal(
    w.env.db.get("SELECT status FROM contributions WHERE name='Divine' AND item_id=?", fridge.id)!.status,
    'refund_due',
  );
  w.tick(15 * DAY);
  sweep(w.env);
  assert.equal(await q('Someone who loves you'), null);
  assert.equal((await w.item('Double-door fridge')).raised, 550_000);
  assert.ok((await m.money()).moves[0].parts.some((x: any) => x.decision === 'no_answer' && x.name === null));
  sound(w);
});
test('the owner can’t answer for a giver, or see anyone else’s money', async () => {
  const w = await world(),
    m = await mover(w),
    j = JSON.stringify(await m.money());
  for (const c of w.env.db.all('SELECT token, reach FROM contributions'))
    assert.ok(!j.includes(c.token) && !(c.reach && j.includes(c.reach)));
  const keza = await w.login('keza');
  assert.equal((await keza('GET', `${m.base}/money`)).status, 404);
  assert.equal((await w.guest('GET', `${m.base}/money`)).status, 401);
});
test('money with nowhere to go waits 30 days, then goes back', async () => {
  const w = await world(),
    m = await mover(w),
    fridge = await w.item('Double-door fridge');
  assert.equal((await m.me('DELETE', `${m.base}/items/${fridge.id}`)).status, 409);
  assert.equal((await m.me('DELETE', `${m.base}/items/${fridge.id}?money=keep`)).status, 200);
  const x = await m.money();
  assert.ok(x.totals, JSON.stringify(x));
  assert.deepEqual([x.totals.waiting, x.totals.refunding], [500_000, 150_000]);
  sound(w);
  assert.equal(
    (
      await m.go({
        from: { kind: 'waiting', id: '' },
        to: { kind: 'item', id: (await laptopFor(w)).id },
        amount: 200_000,
      })
    ).status,
    201,
  );
  sound(w);
  w.tick(31 * DAY);
  sweep(w.env);
  const y = await m.money();
  assert.deepEqual([y.totals.waiting, y.totals.refunding], [0, 450_000]);
  sound(w);
});
test('a funded gift still waiting for an address can give money up, and goes back to collecting', async () => {
  const w = await world(),
    m = await mover(w);
  w.env.db.run("UPDATE registries SET delivery_area='' WHERE slug=?", w.slug);
  const g = await w.give('Double-door fridge', { amount: 200_000 });
  await w.settle(g.body.next);
  const fridge = await w.item('Double-door fridge');
  assert.equal(fridge.state, 'gifted');
  assert.equal(
    (
      await m.go({
        from: { kind: 'item', id: fridge.id },
        to: { kind: 'goal', id: (await w.goalOf(w.slug, 'Four nights')).id },
        amount: 100_000,
      })
    ).status,
    201,
  );
  const f = await w.item('Double-door fridge');
  assert.deepEqual([f.state, f.remaining], ['funding', 100_000]);
  sound(w);
});
test('money already with a shop can’t be moved', async () => {
  const w = await world(),
    m = await mover(w),
    i = await w.item('Double-door fridge'),
    g = await w.give('Double-door fridge', { amount: 200_000 });
  await w.settle(g.body.next);
  assert.equal(
    (
      await m.go({
        from: { kind: 'item', id: i.id },
        to: { kind: 'item', id: (await laptopFor(w)).id },
        amount: 1000,
      })
    ).status,
    422,
  );
});
test('a goal’s money goes to a named payee, only when collecting is over, and only once it’s approved', async () => {
  const w = await world(),
    m = await mover(w, F),
    admin = await w.login('admin'),
    g = await w.goalOf(F, 'My flight'),
    p = `${m.base}/goals/${g.id}`,
    ask = { amount: 400_000, payee: 'An airline', purpose: 'Ticket', evidence: 'Booking 1' };
  assert.equal((await m.me('POST', `${p}/payouts`, ask)).status, 409, 'still collecting');
  await m.me('PATCH', p, { status: 'closed' });
  assert.equal((await m.me('POST', `${p}/payouts`, { ...ask, amount: 650_001 })).status, 422);
  const r = await m.me('POST', `${p}/payouts`, ask);
  assert.equal(r.status, 201);
  assert.equal(r.body.available, 250_000);
  assert.equal((await m.me('DELETE', `${p}?money=refund`)).status, 409);
  const id = r.body.payouts[0].id,
    act = (step: string, text = '') => admin('POST', `/admin/goal-payments/${id}`, { step, text });
  assert.equal((await act('paid', 'X')).status, 409, 'approval comes first');
  assert.equal((await act('approve')).status, 200);
  assert.equal((await w.goalOf(F, 'My flight')).spent, 0);
  assert.equal((await act('paid', 'TR-9')).status, 200);
  assert.equal((await act('paid', 'TR-9')).status, 409);
  sound(w);
  const v = await w.goalOf(F, 'My flight');
  assert.deepEqual([v.spent, v.raised], [400_000, 650_000]);
  assert.equal(reconcile(w.env).paidForGoals, 650_000);
  assert.equal((await m.me('POST', `/admin/goal-payments/${id}`, { step: 'approve' })).status, 403);
  const again = await m.me('POST', `${p}/payouts`, { ...ask, amount: 250_000 });
  await admin(
    'POST',
    `/admin/goal-payments/${again.body.payouts.find((x: any) => x.status === 'requested').id}`,
    { step: 'decline', text: 'No invoice' },
  );
  assert.equal((await m.money()).sources.find((s: any) => s.id === g.id).canMove > 0, true);
  sound(w);
});
test('a payment that arrives late still counts if the goal has room, and is refunded if not', async () => {
  const w = await world(),
    a = await w.giveGoal(F, 'My flight', 300_000),
    b = await w.giveGoal(F, 'My flight', 50_000);
  w.tick(20 * MIN);
  sweep(w.env);
  const c = await w.giveGoal(F, 'My flight', 100_000);
  await w.settle(c.body.next);
  await w.settle(b.body.next);
  await w.settle(a.body.next);
  assert.equal((await w.goalOf(F, 'My flight')).raised, 800_000);
  assert.equal(
    w.env.db.get('SELECT status FROM contributions WHERE token=?', a.body.token)!.status,
    'refund_due',
  );
  sound(w);
});
test('gifts someone has given come from their own receipts', async () => {
  const w = await world(),
    t = w.env.db.get("SELECT token FROM contributions WHERE name='Samuel' AND amount=25000")!.token;
  const r = await w.guest('POST', '/given', { tokens: [t, 'nonsense'] });
  assert.equal(r.body.gifts.length, 1);
  assert.equal(r.body.gifts[0].question, true);
  assert.deepEqual((await w.guest('POST', '/given', {})).body, { pending: [], reserved: [], gifts: [] });
});
for (const address of [true, false])
  test(`no order of events loses a franc or moves restricted money (${address ? 'orders go straight to shops' : 'orders wait for an address'})`, async () => {
    const w = await world(),
      m = await mover(w),
      admin = await w.login('admin');
    stay(w);
    let s = 7;
    const r = (n: number) => (s = (s * 48271) % 2147483647) % n,
      pick = <T>(x: T[]) => x[r(x.length)]!;
    sound(w);
    w.env.db.run("UPDATE registry_items SET qty=5 WHERE name LIKE 'Terracotta%'");
    if (!address) w.env.db.run("UPDATE registries SET delivery_area='' WHERE slug=?", w.slug);
    for (let k = 0; k < 260; k++) {
      const x = await m.money(),
        what = r(8);
      if (what === 7) {
        const g = await w.give(pick(['Terracotta', 'Terracotta', 'Agaseke', 'Hand-blown']), {
          qty: 1 + r(2),
          preference: pick(['flexible', 'specific']),
        });
        if (g.status === 201) await w.settle(g.body.next, pick(['approve', 'approve', 'decline']));
        sound(w);
        const i = await w.item('Terracotta');
        assert.ok(
          i.gifted + i.left <= 5 && i.remaining + i.raised + i.held <= Math.max(i.share, i.given),
          JSON.stringify(i),
        );
        continue;
      }
      if (what < 2) {
        const t = pick(x.targets as any[]);
        if (t) {
          const g = await w.guest(
            'POST',
            `/r/${w.slug}/${t.kind === 'goal' ? 'goals' : 'items'}/${t.id}/${t.kind === 'goal' ? 'give' : 'gift'}`,
            {
              name: `G${k}`,
              amount: Math.min(t.remaining, 2000 + r(90_000)),
              preference: pick(['flexible', 'specific']),
              method: 'card',
            },
          );
          if (g.status === 201)
            await w.settle(g.body.next, pick(['approve', 'approve', 'approve', 'decline']));
        }
      } else if (what < 5) {
        const from = pick(x.sources as any[]),
          to = pick(x.targets as any[]);
        if (from && to)
          await m.go({
            from: { kind: from.kind, id: from.id },
            to: { kind: to.kind, id: to.id },
            amount: r(3) ? Math.min(from.canMove, to.remaining, 1 + r(150_000)) : 0,
            ask: !!r(2),
          });
      } else if (what === 5) {
        const q = w.env.db.all(
          "SELECT q.id, c.token FROM reallocation_parts q JOIN contributions c ON c.id=q.contribution_id WHERE q.decision='waiting'",
        );
        if (q.length) {
          const z = pick(q);
          await w.guest('POST', `/receipts/${z.token}/answer`, {
            question: z.id,
            choice: pick(['agree', 'keep', 'refund']),
          });
        }
      } else {
        const f = w.env.db.get("SELECT id FROM refunds WHERE status='requested'");
        if (f) await admin('POST', `/admin/refunds/${f.id}`, {});
        w.tick(r(3) * DAY);
      }
      sound(w);
    }
    const n = w.env.db.get('SELECT count(*) n FROM reallocations')!.n;
    assert.ok(n > 15, `only ${n} moves`);
  });
test('upgrading keeps every earlier contribution, as money for one thing only', () => {
  const db = openSqlite(':memory:'),
    t = '2026-01-01T00:00:00.000Z';
  db.exec(V1);
  db.exec('PRAGMA user_version=1');
  db.exec('PRAGMA foreign_keys=OFF');
  const put = (table: string, o: Record<string, unknown>) => {
    const need = db
      .all<any>(`PRAGMA table_info(${table})`)
      .filter((c) => c.notnull && c.dflt_value === null && !(c.name in o));
    const all: Record<string, unknown> = { ...o };
    for (const c of need) all[c.name] = /_at$/.test(c.name) ? t : c.type === 'INTEGER' ? 1 : 'x';
    db.run(
      `INSERT INTO ${table} (${Object.keys(all).join(',')}) VALUES (${Object.keys(all)
        .map(() => '?')
        .join(',')})`,
      ...(Object.values(all) as any[]),
    );
  };
  put('retailers', { id: 'rt', status: 'active' });
  put('users', { id: 'u', role: 'customer', email: 'a@b.example' });
  put('products', { id: 'p', retailer_id: 'rt', status: 'active' });
  put('registries', { id: 'r', owner_id: 'u', occasion: 'wedding', privacy: 'public', status: 'active' });
  put('registry_items', { id: 'i', registry_id: 'r', source: 'partner', product_id: 'p' });
  put('orders', {
    id: 'o',
    registry_id: 'r',
    item_id: 'i',
    retailer_id: 'rt',
    product_id: 'p',
    status: 'awaiting_contributions',
    total: 9000,
    unit_price: 9000,
    qty: 1,
  });
  for (const [id, amount, status] of [
    ['ct_a', 5000, 'confirmed'],
    ['ct_b', 3000, 'refund_due'],
    ['ct_c', 1000, 'expired'],
  ] as const) {
    put('contributions', {
      id,
      token: id,
      registry_id: 'r',
      item_id: 'i',
      order_id: 'o',
      amount,
      status,
      confirmed_at: status === 'expired' ? null : t,
    });
    put('payments', {
      id: `p${id}`,
      contribution_id: id,
      amount,
      status: status === 'expired' ? 'failed' : 'succeeded',
    });
    if (status !== 'expired')
      for (const [acc, d, c] of [
        ['provider', amount, 0],
        ['gift_funds', 0, amount],
      ] as const)
        put('ledger_entries', { txn: id, ref: id, account: acc, debit: d, credit: c });
  }
  put('refunds', {
    id: 'f',
    payment_id: 'pct_b',
    contribution_id: 'ct_b',
    order_id: 'o',
    amount: 3000,
    status: 'requested',
  });
  migrate(db);
  assert.deepEqual(
    db.all('SELECT DISTINCT preference p FROM contributions').map((x: any) => x.p),
    ['specific'],
  );
  assert.deepEqual(
    db.all('SELECT status, amount FROM allocations ORDER BY amount').map((x: any) => [x.status, x.amount]),
    [
      ['refund_due', 3000],
      ['active', 5000],
    ],
  );
  assert.ok(reconcile({ db } as any).balanced);
});
test('the upgrade to v3 opens small gifts to part-giving, but respects a dear one its owner switched off', () => {
  const db = openSqlite(':memory:');
  migrate(db);
  db.exec('PRAGMA foreign_keys=OFF');
  const cols = 'id,registry_id,source,product_id,url,name,price,qty,group_enabled,created_at';
  for (const [id, source, price, qty, on] of [
    ['small', 'partner', 35_000, 1, 0],
    ['pair', 'partner', 120_000, 2, 0],
    ['off', 'partner', 300_000, 1, 0],
    ['on', 'partner', 850_000, 1, 1],
    ['ext', 'external', 9_000, 1, 0],
  ] as const)
    db.run(
      `INSERT INTO registry_items (${cols}) VALUES (?,?,?,?,?,?,?,?,?,?)`,
      id,
      'r',
      source,
      source === 'partner' ? 'p' : null,
      source === 'external' ? 'https://a.example' : null,
      id,
      price,
      qty,
      on,
      't',
    );
  db.exec(`INSERT INTO retailers (id,slug,name,status,created_at) VALUES ('rt','rt','rt','active','t'); INSERT INTO users (id,role,name,email,password_hash,created_at) VALUES ('u','customer','u','u@a.example','x','t'); INSERT INTO products (id,retailer_id,name,category,price,stock,created_at,updated_at) VALUES ('p','rt','p','tech',1,1,'t','t');
    INSERT INTO registries (id,slug,owner_id,occasion,title,hosts,cover,privacy,created_at) VALUES ('r','r','u','other','r','r','','public','t'); ALTER TABLE registries DROP COLUMN handover; ALTER TABLE registries DROP COLUMN nudged_at; ALTER TABLE registries DROP COLUMN any_amount; ALTER TABLE registries DROP COLUMN show_owner; ALTER TABLE goals DROP COLUMN topped; DROP TABLE recoveries; PRAGMA user_version=2`);
  migrate(db);
  assert.deepEqual(
    Object.fromEntries(db.all('SELECT id, group_enabled g FROM registry_items').map((x: any) => [x.id, x.g])),
    { small: 1, pair: 1, off: 0, on: 1, ext: 0 },
  );
  assert.equal(db.get<any>('PRAGMA user_version')!.user_version, 5);
  migrate(db);
});
