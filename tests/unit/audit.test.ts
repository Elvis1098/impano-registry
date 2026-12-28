/** Each of these went wrong once. They are the promises people rely on when money is involved. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseLink } from '../../server/services/link-meta';
import { reconcile } from '../../server/services/ledger';
import { MIN, world } from './helpers';

type W = Awaited<ReturnType<typeof world>>;
const DAY = 1440 * MIN;
const HOODIE = { source: 'custom', name: 'Green hoodie', price: 20_000, seller: 'A stall', group: true };

async function owner(w: W, slug = w.slug) {
  const c = await w.login('aline');
  w.env.db.run("UPDATE sessions SET expires_at='2099-01-01T00:00:00.000Z'");
  const id = w.env.db.get('SELECT id FROM registries WHERE slug=?', slug)!.id as string;
  const path = `/me/registries/${id}`;
  const move = async (from: object, to: object, amount: number, ask = false) => {
    const b = { from, to, amount, ask, reason: '' };
    const plan = await c('POST', `${path}/moves/preview`, b);
    return plan.status === 200 ? c('POST', `${path}/moves`, { ...b, stamp: plan.body.stamp }) : plan;
  };
  const mine = async (name: string) =>
    (await c('GET', path)).body.items.find((i: any) => i.name.startsWith(name));
  return { c, id, path, move, mine };
}
/** Beyond the books balancing: no money may sit where nothing will ever happen to it. */
function sound(w: W) {
  const r = reconcile(w.env);
  assert.ok(r.balanced, JSON.stringify(r));
  assert.equal(w.env.db.get('PRAGMA foreign_key_check'), undefined);
  const stranded = w.env.db.all(
    "SELECT a.id FROM allocations a JOIN orders o ON o.id=a.order_id WHERE a.status='active' AND o.status IN ('cancelled','refunded')",
  );
  assert.deepEqual(stranded, [], 'no money is left on a cancelled order');
}
const receipt = async (w: W, token: string) => (await w.guest('GET', `/receipts/${token}`)).body;
const paid = async (w: W, name: string, o: object) => {
  const g = await w.give(name, o as Record<string, unknown>);
  assert.equal(g.status, 201, JSON.stringify(g.body));
  await w.settle(g.body.next);
  return g.body.token as string;
};

test('a goal can’t be renamed while people are deciding whether to move money to it', async () => {
  const w = await world(),
    o = await owner(w);
  const token = await paid(w, 'Double-door fridge', { amount: 10_000 });
  const goal = { kind: 'study', title: 'School fees for Keza', target: 500_000 };
  const made = await o.c('POST', `${o.path}/goals`, goal);
  assert.equal(made.status, 201, JSON.stringify(made.body));
  const fridge = await w.item('Double-door fridge');
  assert.equal(
    (await o.move({ kind: 'item', id: fridge.id }, { kind: 'goal', id: made.body.id }, 0, true)).status,
    201,
  );
  const rename = () => o.c('PATCH', `${o.path}/goals/${made.body.id}`, { title: 'My new phone' });
  assert.equal((await rename()).status, 422);
  // Even if the name changed some other way, a yes to one thing is never a yes to another.
  w.env.db.run("UPDATE goals SET title='My new phone' WHERE id=?", made.body.id);
  const q = (await receipt(w, token)).question;
  assert.equal(
    (await w.guest('POST', `/receipts/${token}/answer`, { question: q.id, choice: 'agree' })).body.error.code,
    'changed',
  );
  assert.equal((await receipt(w, token)).where[0].itemId, fridge.id);
  sound(w);
});

test('cancelling an order while someone is paying never strands their money', async () => {
  const w = await world(),
    admin = await w.login('admin');
  const g = await w.give('Agaseke');
  const order = w.env.db.get('SELECT order_id FROM contributions WHERE token=?', g.body.token)!.order_id;
  assert.equal((await admin('POST', `/admin/orders/${order}/cancel`, { reason: 'Test' })).status, 200);
  await w.settle(g.body.next);
  const r = await receipt(w, g.body.token),
    i = await w.item('Agaseke');
  // It either still counts as the gift, or it goes back. Never neither.
  assert.ok(
    (r.status === 'confirmed' && i.state === 'gifted') || r.status === 'refund_due',
    `${r.status} ${i.state}`,
  );
  sound(w);
});

test('a complaint is refunded to the person who made it, wherever their money is now', async () => {
  const w = await world(),
    o = await owner(w),
    admin = await w.login('admin');
  const token = await paid(w, 'Agaseke', { amount: 5_000, preference: 'flexible' });
  const basket = await w.item('Agaseke');
  const goal = await o.c('POST', `${o.path}/goals`, { kind: 'study', title: 'Fees', target: 50_000 });
  await o.move({ kind: 'item', id: basket.id }, { kind: 'goal', id: goal.body.id }, 5_000);
  const others = [await paid(w, 'Agaseke', { amount: 10_000 })];
  others.push(await paid(w, 'Agaseke', { amount: (await w.item('Agaseke')).remaining }));
  await w.guest('POST', `/receipts/${token}/problem`, { topic: 'Other', details: 'Please send it back' });
  const d = w.env.db.get("SELECT id FROM disputes WHERE status='open' ORDER BY rowid DESC")!.id;
  assert.equal(
    (await admin('POST', `/admin/disputes/${d}`, { resolution: 'Refunded', refund: true })).status,
    200,
  );
  assert.equal((await receipt(w, token)).status, 'refund_due');
  for (const t of others) assert.equal((await receipt(w, t)).status, 'confirmed', 'nobody else is affected');
  sound(w);
});

test('a refund date is kept after some of the money moves away', async () => {
  const w = await world(),
    o = await owner(w);
  await o.c('POST', `${o.path}/items`, HOODIE);
  const stays = await paid(w, 'Green hoodie', { amount: 12_000 });
  await paid(w, 'Green hoodie', { amount: 8_000, preference: 'flexible' });
  const pot = (await o.mine('Green hoodie')).fund,
    fridge = await w.item('Double-door fridge');
  assert.equal(
    (await o.move({ kind: 'goal', id: pot.id }, { kind: 'item', id: fridge.id }, 8_000)).status,
    201,
  );
  const due = (await receipt(w, stays)).decideBy;
  assert.match(due, /^\d{4}-/);
  w.tick(Date.parse(due) - w.env.clock.now() + 2 * DAY);
  await w.reg();
  assert.equal((await receipt(w, stays)).status, 'refund_due');
  sound(w);
});

test('moving a little of someone’s money doesn’t push back the date for the rest', async () => {
  const w = await world(),
    o = await owner(w);
  await o.c('PATCH', o.path, { eventDate: '' });
  await o.c('POST', `${o.path}/items`, HOODIE);
  const token = await paid(w, 'Green hoodie', { amount: 12_000, preference: 'flexible' });
  const before = (await receipt(w, token)).decideBy,
    pot = (await o.mine('Green hoodie')).fund;
  w.tick(60 * DAY);
  const fridge = await w.item('Double-door fridge');
  await o.move({ kind: 'goal', id: pot.id }, { kind: 'item', id: fridge.id }, 1);
  assert.equal((await o.mine('Green hoodie')).decideBy, before);
});

test('paying the rest yourself has to use everything people gave', async () => {
  const w = await world(),
    o = await owner(w);
  await o.c('POST', `${o.path}/items`, HOODIE);
  await paid(w, 'Green hoodie', { amount: 12_000 });
  const pot = (await o.mine('Green hoodie')).fund;
  await o.c('PATCH', `${o.path}/goals/${pot.id}`, { status: 'closed' });
  const ask = (amount: number) =>
    o.c('POST', `${o.path}/goals/${pot.id}/payouts`, {
      amount,
      payee: 'Stall',
      purpose: 'Hoodie',
      evidence: '1',
      topUp: true,
    });
  assert.equal((await ask(1)).body.error.code, 'use_all');
  assert.equal((await ask(12_000)).status, 201);
});

test('a hostile page can’t hold up the server', () => {
  for (const piece of ['<script', '<meta ', '<title', '<script type="application/ld+json">']) {
    const html = `<title>Pot</title>${piece.repeat(Math.ceil(1_500_000 / piece.length))}`,
      t = performance.now();
    assert.equal(parseLink(html, 'https://shop.example/').name, 'Pot');
    assert.ok(performance.now() - t < 1500, `${piece}: ${Math.round(performance.now() - t)} ms`);
  }
});

test('a private goal is never named to people who can’t see it', async () => {
  const w = await world(),
    o = await owner(w);
  const secret = await o.c('POST', `${o.path}/goals`, {
    kind: 'study',
    title: 'Surgery for mum',
    target: 90_000,
    visibility: 'private',
  });
  const open = await o.c('POST', `${o.path}/goals`, { kind: 'study', title: 'Fees', target: 90_000 });
  const give = await w.guest('POST', `/r/${w.slug}/goals/${secret.body.id}/give`, {
    name: 'T',
    preference: 'flexible',
    method: 'card',
    amount: 5_000,
  });
  await w.settle(give.body.next);
  assert.equal(
    (await o.move({ kind: 'goal', id: secret.body.id }, { kind: 'goal', id: open.body.id }, 5_000)).status,
    201,
  );
  const page = await w.guest('GET', `/r/${w.slug}/goals/${open.body.id}`);
  assert.match(JSON.stringify(page.body.updates), /another goal/);
  assert.ok(!JSON.stringify(page.body).includes('Surgery'));
});

test('where to bring a gift is only told to someone who is still bringing it', async () => {
  const w = await world(),
    o = await owner(w);
  await o.c('PATCH', o.path, { handover: 'KG 11 Ave 23' });
  const i = await w.item('Cast-iron');
  const c = await w.guest('POST', `/r/${w.slug}/items/${i.id}/claim`, {
    name: 'Keza',
    contact: '0788123456',
  });
  await w.guest('POST', `/claims/${c.body.token}`, { status: 'released' });
  assert.equal((await w.guest('GET', `/claims/${c.body.token}`)).body.handover, '');
});

test('a shop can’t change what people have already given towards, or undo a sale by saving an old form', async () => {
  const w = await world(),
    shop = await w.login('shop');
  const own = (await shop('GET', '/retailer/products')).body as any[];
  const p = own.find((x) => x.name.startsWith('Double-door fridge')) ?? own[0];
  const it = w.env.db.get(
    'SELECT i.id, i.name, r.slug FROM registry_items i JOIN registries r ON r.id=i.registry_id WHERE i.product_id=? AND r.slug=?',
    p.id,
    w.slug,
  )!;
  assert.ok(it);
  await paid(w, it.name, { amount: 5_000 });
  const save = {
    name: 'Mini bar fridge',
    description: 'Small',
    category: p.category,
    price: p.price,
    stock: p.stock,
    stockWas: p.stock,
    image: p.image,
    status: 'active',
  };
  w.env.db.run('UPDATE products SET stock=stock-1 WHERE id=?', p.id);
  assert.equal((await shop('PUT', `/retailer/products/${p.id}`, save)).status, 200);
  assert.equal(w.env.db.get('SELECT stock FROM products WHERE id=?', p.id)!.stock, p.stock - 1);
  const now = await w.item(it.name);
  assert.equal(now.name, it.name);
  assert.equal(now.description, p.description);
});

test('a blocked registry can’t spend or move anything', async () => {
  const w = await world(),
    o = await owner(w),
    admin = await w.login('admin');
  await paid(w, 'Double-door fridge', { amount: 5_000, preference: 'flexible' });
  const fridge = await w.item('Double-door fridge'),
    basket = await w.item('Agaseke');
  await admin('POST', `/admin/registries/${o.id}/status`, { status: 'blocked' });
  assert.equal(
    (await o.move({ kind: 'item', id: fridge.id }, { kind: 'item', id: basket.id }, 5_000)).status,
    409,
  );
  assert.equal((await o.c('PATCH', o.path, { title: 'x' })).status, 409);
  assert.equal((await o.c('GET', o.path)).status, 200, 'its owner can still look');
});

test('a payment service that doesn’t answer is not treated as “nothing happened”', async () => {
  const w = await world(),
    real = w.pay.createCharge.bind(w.pay);
  w.pay.createCharge = async () => {
    throw new Error('timeout');
  };
  const g = await w.give('Agaseke');
  assert.equal(g.status, 502);
  assert.doesNotMatch(g.body.error.message, /safe to try again/);
  assert.equal((await w.item('Agaseke')).state, 'available');
  w.pay.createCharge = real;
  const p = w.env.db.get('SELECT id FROM payments ORDER BY rowid DESC')!;
  const { applyPaymentEvent } = await import('../../server/services/gifting');
  applyPaymentEvent(w.env, { eventId: 'e1', providerRef: 'late-1', reference: p.id, type: 'succeeded' });
  assert.equal((await w.item('Agaseke')).state, 'gifted', 'found by our own reference');
  sound(w);
});

test('a slow refund finishes when the provider says so, and a wrong amount reaches a person', async () => {
  const w = await world(),
    admin = await w.login('admin');
  const token = await paid(w, 'Double-door fridge', { amount: 10_000 });
  const order = w.env.db.get('SELECT order_id FROM contributions WHERE token=?', token)!.order_id;
  await admin('POST', `/admin/orders/${order}/cancel`, { reason: 'Test' });
  w.pay.refund = async () => ({ status: 'processing' as never });
  const f = w.env.db.get(
    'SELECT f.id FROM refunds f JOIN contributions c ON c.id=f.contribution_id WHERE c.token=?',
    token,
  )!.id;
  await admin('POST', `/admin/refunds/${f}`, {});
  assert.equal((await receipt(w, token)).status, 'refund_due');
  const { applyPaymentEvent } = await import('../../server/services/gifting');
  applyPaymentEvent(w.env, { eventId: 'e2', providerRef: '', reference: f, type: 'refund_succeeded' });
  assert.equal((await receipt(w, token)).status, 'refunded');
  const g = await w.give('Agaseke'),
    ref = g.body.next.split('/').pop();
  assert.throws(() =>
    applyPaymentEvent(w.env, { eventId: 'e3', providerRef: ref, type: 'succeeded', amount: 1 }),
  );
  assert.ok(
    w.env.db.get("SELECT 1 FROM notifications WHERE title LIKE 'A payment arrived with the wrong amount%'"),
  );
  sound(w);
});

test('“any amount” waits for the owner, is never more than the list needs, and goes back if it isn’t used', async () => {
  const w = await world(),
    o = await owner(w);
  const give = (amount: number, x: object = {}) =>
    w.guest('POST', `/r/${w.slug}/any/give`, {
      name: 'Uncle Théo',
      method: 'momo',
      phone: '0788123456',
      amount,
      ...x,
    });
  const { any } = await w.reg();
  assert.ok(any.most > 0);
  assert.match(any.by, /^\d{4}-/);
  assert.equal((await give(100)).status, 422);
  assert.equal((await give(any.most + 1)).status, 422);
  const g = await give(50_000);
  assert.equal(g.status, 201, JSON.stringify(g.body));
  await w.settle(g.body.next);
  sound(w);
  assert.equal((await w.reg()).any.most, any.most - 50_000);
  let r = await receipt(w, g.body.token);
  assert.deepEqual([r.any, r.status, r.where[0].kind], [true, 'confirmed', 'waiting']);
  const m = (await o.c('GET', `${o.path}/money`)).body,
    wait = m.sources.find((s: any) => s.kind === 'waiting');
  assert.ok(wait.canMove >= 50_000);
  const fridge = await w.item('Double-door fridge');
  assert.equal(
    (await o.move({ kind: 'waiting', id: '' }, { kind: 'item', id: fridge.id }, 20_000)).status,
    201,
  );
  assert.equal((await w.item('Double-door fridge')).raised, fridge.raised + 20_000);
  w.tick(Date.parse(any.by) - w.env.clock.now() + DAY);
  await w.reg();
  r = await receipt(w, g.body.token);
  assert.ok(
    r.refunds.some((f: any) => f.reason === 'Nothing was chosen in time'),
    JSON.stringify(r.refunds),
  );
  sound(w);
  await o.c('PATCH', o.path, { anyAmount: false });
  assert.equal((await w.reg()).any, null, 'the owner can switch it off');
  assert.equal((await give(5_000)).status, 409);
});

test('someone with a problem about “any amount” money can report it and be refunded', async () => {
  const w = await world(),
    admin = await w.login('admin');
  const g = await w.guest('POST', `/r/${w.slug}/any/give`, { name: 'T', method: 'card', amount: 5_000 });
  await w.settle(g.body.next);
  assert.equal(
    (await w.guest('POST', `/receipts/${g.body.token}/problem`, { topic: 'Other', details: 'Mistake' }))
      .status,
    201,
  );
  const d = w.env.db.get("SELECT id FROM disputes WHERE status='open' ORDER BY rowid DESC")!.id;
  assert.equal(
    (await admin('POST', `/admin/disputes/${d}`, { resolution: 'Refunded', refund: true })).status,
    200,
  );
  assert.equal((await receipt(w, g.body.token)).status, 'refund_due');
  sound(w);
});

test('a link-only registry can’t be found by guessing its title', async () => {
  const w = await world(),
    me = await w.login('aline');
  const make = async (privacy: string) =>
    (
      await me('POST', '/me/registries', {
        occasion: 'birthday',
        title: 'Grace’s lunch',
        hosts: 'Grace',
        privacy,
      })
    ).body.slug;
  assert.match(await make('unlisted'), /^grace-?s-lunch-\w{8}$/);
  assert.equal((await make('public')).replace(/-?s-/, 's-'), 'graces-lunch');
});

test('two sign-ups with one number at the same moment get a clear answer', async () => {
  const w = await world(),
    go = () =>
      w.guest('POST', '/auth/signup', { name: 'Keza', login: '0788999111', password: 'a-long-password' });
  assert.deepEqual((await Promise.all([go(), go()])).map((r) => r.status).sort(), [201, 422]);
  assert.equal((await w.guest('POST', '/auth/login', {}, { origin: 'nonsense' })).status, 403);
});

test('whatever people do, in whatever order, the books balance and no money is stranded', async () => {
  for (const seed of [1, 2, 3, 4]) {
    let s = seed;
    const roll = (n: number) => {
      s = (s * 1103515245 + 12345) % 2147483648;
      return Math.floor((s / 2147483648) * n);
    };
    const w = await world(),
      o = await owner(w),
      admin = await w.login('admin'),
      open: string[] = [],
      tokens: string[] = [];
    let paidIn = 0;
    for (let k = 0; k < 45; k++) {
      const list = (await w.reg()).items.filter((i: any) => i.source === 'partner' && i.remaining > 1000),
        i = list[roll(list.length)],
        pref = roll(2) ? 'flexible' : 'specific';
      switch (roll(8)) {
        case 0:
        case 1:
          if (i) {
            const g = await w.give(i.name, {
              amount: 500 + roll(Math.min(i.remaining, 90_000) - 500),
              preference: pref,
            });
            if (g.status === 201) {
              open.push(g.body.next);
              tokens.push(g.body.token);
            }
          }
          break;
        case 2: {
          const g = await w.guest('POST', `/r/${w.slug}/any/give`, {
            name: 'T',
            method: 'card',
            amount: 500 + roll(60_000),
          });
          if (g.status === 201) {
            open.push(g.body.next);
            tokens.push(g.body.token);
          }
          break;
        }
        case 3:
        case 4: {
          const n = open.pop();
          if (n && (await w.settle(n, roll(5) ? 'approve' : 'decline')).status === 200) paidIn++;
          break;
        }
        case 5: {
          const m = (await o.c('GET', `${o.path}/money`)).body,
            from = m.sources.filter((x: any) => x.canMove > 0),
            to = m.targets;
          if (from.length && to.length) {
            const a = from[roll(from.length)],
              b = to[roll(to.length)];
            await o.move(
              { kind: a.kind, id: a.id },
              { kind: b.kind, id: b.id },
              1 + roll(Math.min(a.canMove, b.remaining)),
              !!roll(2),
            );
          }
          break;
        }
        case 6: {
          const x = w.env.db.all(
            "SELECT id FROM orders WHERE status IN ('awaiting_contributions','fully_funded','awaiting_retailer')",
          );
          if (x.length)
            await admin('POST', `/admin/orders/${x[roll(x.length)]!.id}/cancel`, { reason: 'Test' });
          break;
        }
        case 7:
          w.tick(roll(3) * DAY + roll(20) * MIN);
          break;
      }
      sound(w);
    }
    assert.ok(paidIn > 2);
    w.tick(200 * DAY);
    await w.reg();
    sound(w);
    for (const t of tokens)
      assert.ok(
        !(await receipt(w, t)).where.some((x: any) => x.kind === 'waiting' && x.status === 'active'),
        `seed ${seed}: nothing waits past its date`,
      );
  }
});
