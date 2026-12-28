import assert from 'node:assert/strict';
import { test } from 'node:test';
import { reconcile } from '../../server/services/ledger';
import { applyPaymentEvent } from '../../server/services/gifting';
import { MIN, world } from './helpers';
test('a part-gift raises the total only once it is paid', async () => {
  const w = await world(),
    g = await w.give('Double-door fridge', { amount: 50_000 });
  assert.equal(g.status, 201);
  let i = await w.item('Double-door fridge');
  assert.deepEqual([i.raised, i.held, i.remaining], [650_000, 50_000, 150_000]);
  await w.settle(g.body.next);
  i = await w.item('Double-door fridge');
  assert.deepEqual([i.raised, i.held, i.remaining, i.state], [700_000, 0, 150_000, 'funding']);
});
test('a gift can’t be overfunded, even by two people paying at once', async () => {
  const w = await world();
  assert.equal((await w.give('Double-door fridge', { amount: 200_001 })).body.error.code, 'too_much');
  const [a, b] = await Promise.all([
    w.give('Double-door fridge', { amount: 150_000 }),
    w.give('Double-door fridge', { amount: 150_000 }),
  ]);
  assert.deepEqual([a.status, b.status].sort(), [201, 422]);
});
test('contributions below the minimum are refused, except to finish a gift', async () => {
  const w = await world();
  assert.equal((await w.give('Double-door fridge', { amount: 400 })).body.error.code, 'too_little');
  await w.settle((await w.give('Double-door fridge', { amount: 199_000 })).body.next);
  const last = await w.give('Double-door fridge', { amount: 1_000 });
  assert.equal(last.status, 201);
  await w.settle(last.body.next);
  const i = await w.item('Double-door fridge');
  assert.equal(i.state, 'gifted');
  assert.equal(i.orderStatus, 'awaiting_retailer', 'funded gifts go to the shop, they are not yet bought');
});
test('the same single gift can’t be sold twice', async () => {
  const w = await world(),
    a = await w.give('Agaseke');
  assert.equal(a.status, 201);
  assert.equal((await w.give('Agaseke')).body.error.code, 'held');
  await w.settle(a.body.next);
  assert.equal((await w.give('Agaseke')).body.error.code, 'gone');
});
test('an unfinished checkout frees the gift after 15 minutes', async () => {
  const w = await world();
  await w.give('Agaseke');
  assert.equal((await w.item('Agaseke')).state, 'reserved');
  w.tick(16 * MIN);
  assert.equal((await w.item('Agaseke')).state, 'available');
});
test('a declined payment charges nothing and frees the gift', async () => {
  const w = await world(),
    a = await w.give('Agaseke');
  await w.settle(a.body.next, 'decline');
  assert.equal((await w.item('Agaseke')).state, 'available');
  assert.equal((await w.guest('GET', `/receipts/${a.body.token}`)).body.status, 'failed');
});
test('a provider event delivered three times counts once', async () => {
  const w = await world(),
    g = await w.give('Double-door fridge', { amount: 10_000 }),
    h = await w.pay.simulate(g.body.next.split('/').pop(), 'approve');
  for (let k = 0; k < 3; k++) {
    const r = await w.app.fetch(
      new Request('http://impano.test/api/webhooks/payments/sandbox', {
        method: 'POST',
        body: h.body,
        headers: { 'x-signature': h.signature },
      }),
    );
    assert.equal(r.status, 200);
  }
  assert.equal((await w.item('Double-door fridge')).raised, 660_000);
  assert.ok(reconcile(w.env).balanced);
});
test('forged and wrong-amount payment events are refused', async () => {
  const w = await world(),
    g = await w.give('Double-door fridge', { amount: 10_000 }),
    ref = g.body.next.split('/').pop();
  const r = await w.app.fetch(
    new Request('http://impano.test/api/webhooks/payments/sandbox', {
      method: 'POST',
      body: JSON.stringify({ eventId: 'x', providerRef: ref, type: 'succeeded' }),
      headers: { 'x-signature': 'nope' },
    }),
  );
  assert.equal(r.status, 401);
  assert.throws(
    () => applyPaymentEvent(w.env, { eventId: 'y', providerRef: ref, type: 'succeeded', amount: 100 }),
    /mismatch/,
  );
  assert.equal((await w.item('Double-door fridge')).raised, 650_000);
});
test('a late payment counts if the gift is still free', async () => {
  const w = await world(),
    a = await w.give('Agaseke'),
    ref = a.body.next.split('/').pop();
  w.tick(20 * MIN);
  await w.item('Agaseke');
  applyPaymentEvent(w.env, { eventId: 'late1', providerRef: ref, type: 'succeeded' });
  assert.equal((await w.guest('GET', `/receipts/${a.body.token}`)).body.status, 'confirmed');
  assert.equal((await w.item('Agaseke')).state, 'gifted');
});
test('a late payment is refunded if someone else has given it', async () => {
  const w = await world(),
    a = await w.give('Agaseke'),
    ref = a.body.next.split('/').pop();
  w.tick(20 * MIN);
  await w.settle((await w.give('Agaseke')).body.next);
  applyPaymentEvent(w.env, { eventId: 'late2', providerRef: ref, type: 'succeeded' });
  assert.equal((await w.guest('GET', `/receipts/${a.body.token}`)).body.status, 'refund_due');
  assert.ok(reconcile(w.env).balanced);
});
test('the price is fixed once someone has paid towards a gift', async () => {
  const w = await world(),
    i = await w.item('Double-door fridge');
  w.env.db.run('UPDATE products SET price=999000 WHERE name=?', i.name);
  assert.equal((await w.item('Double-door fridge')).total, 850_000);
});
test('an external gift can be reserved by one person only', async () => {
  const w = await world(),
    i = await w.item('Cast-iron'),
    p = `/r/${w.slug}/items/${i.id}`;
  const a = await w.guest('POST', `${p}/claim`, { name: 'Jo', contact: '0788123456' });
  assert.equal(a.status, 201);
  assert.equal((await w.guest('POST', `${p}/claim`, { name: 'Sam', contact: '0788123457' })).status, 409);
  assert.equal(
    (await w.guest('POST', `${p}/gift`, { name: 'Sam', method: 'card', preference: 'specific' })).status,
    409,
    'we never take money for external gifts',
  );
  await w.guest('POST', `/claims/${a.body.token}`, { status: 'released' });
  assert.equal((await w.item('Cast-iron')).state, 'available');
});
test('a small gift can be given in part, down to 500 RWF, and is ordered once it adds up', async () => {
  const w = await world();
  let i = await w.item('Agaseke');
  assert.deepEqual([i.price, i.group, i.remaining], [35_000, true, 35_000]);
  assert.equal((await w.give('Agaseke', { amount: 499 })).body.error.code, 'too_little');
  await w.settle((await w.give('Agaseke', { amount: 500 })).body.next);
  await w.settle((await w.give('Agaseke', { amount: 4_500 })).body.next);
  i = await w.item('Agaseke');
  assert.deepEqual([i.raised, i.remaining, i.state, i.givers], [5_000, 30_000, 'funding', 2]);
  assert.equal((await w.give('Agaseke', { amount: 30_001 })).body.error.code, 'too_much');
  await w.settle((await w.give('Agaseke')).body.next);
  i = await w.item('Agaseke');
  assert.deepEqual([i.state, i.raised, i.orderStatus], ['gifted', 35_000, 'awaiting_retailer']);
  assert.ok(reconcile(w.env).balanced);
});
test('when several are wanted, whole ones and part-gifts never get in each other’s way', async () => {
  const w = await world(),
    me = await w.login('aline'),
    id = w.env.db.get("SELECT id FROM registries WHERE slug='aline-and-eric'")!.id,
    lamp = await w.item('Terracotta');
  assert.equal((await me('PATCH', `/me/registries/${id}/items/${lamp.id}`, { qty: 3 })).status, 200);
  const look = async () => {
    const i = await w.item('Terracotta');
    return [i.state, i.raised, i.share, i.remaining, i.left, i.gifted, i.total];
  };
  assert.deepEqual(await look(), ['available', 0, 54_000, 54_000, 3, 0, 162_000]);
  await w.settle((await w.give('Terracotta', { amount: 10_000 })).body.next);
  assert.deepEqual(await look(), ['funding', 10_000, 54_000, 44_000, 2, 0, 162_000]);
  await w.settle((await w.give('Terracotta', { qty: 2 })).body.next);
  assert.deepEqual(await look(), ['funding', 10_000, 54_000, 44_000, 0, 2, 162_000]);
  assert.equal((await w.give('Terracotta', { qty: 1 })).body.error.code, 'too_many');
  assert.equal((await w.give('Terracotta', { amount: 54_000 })).body.error.code, 'too_much');
  await w.settle((await w.give('Terracotta', { amount: 44_000 })).body.next);
  assert.deepEqual(await look(), ['gifted', 162_000, 54_000, 0, 0, 3, 162_000]);
  assert.deepEqual(
    w.env.db
      .all('SELECT qty, total, status FROM orders WHERE item_id=? ORDER BY qty', lamp.id)
      .map((o: any) => [o.qty, o.total, o.status]),
    [
      [1, 54_000, 'awaiting_retailer'],
      [2, 108_000, 'awaiting_retailer'],
    ],
  );
  assert.ok(reconcile(w.env).balanced);
});
test('two whole ones at once can’t exceed what was asked for', async () => {
  const w = await world(),
    g = await w.item('Hand-blown');
  assert.equal(g.left, 1);
  const [a, b] = await Promise.all([w.give('Hand-blown'), w.give('Hand-blown')]);
  assert.deepEqual([a.status, b.status].sort(), [201, 409]);
});
test('the owner can ask for a gift to be given whole, and then part-gifts are refused', async () => {
  const w = await world(),
    me = await w.login('aline'),
    id = w.env.db.get("SELECT id FROM registries WHERE slug='aline-and-eric'")!.id,
    b = await w.item('Agaseke');
  assert.equal((await me('PATCH', `/me/registries/${id}/items/${b.id}`, { group: false })).status, 200);
  assert.equal((await w.give('Agaseke', { amount: 5_000 })).body.error.code, 'whole_only');
  assert.equal((await w.give('Agaseke')).status, 201);
  assert.equal(
    (await me('PATCH', `/me/registries/${id}/items/${b.id}`, { group: true })).status,
    409,
    'not while someone is paying',
  );
});
test('guessing a private registry’s code is slowed down, whichever address is tried', async () => {
  const w = await world();
  const { createApi } = await import('../../server/app');
  const app = createApi(w.env, { read: () => undefined, write() {}, clear() {} }, () => 'one-person');
  const code = async (c: string, p = '/seen') =>
    (
      await app.fetch(
        new Request(`http://impano.test/api/r/mamas-sixtieth${p}`, {
          method: 'POST',
          headers: { 'content-type': 'application/json', 'x-registry-code': c },
          body: '{}',
        }),
      )
    ).status;
  assert.equal(await code('MAMA60'), 200);
  for (let k = 0; k < 40; k++) assert.equal(await code(`WRONG${k}`), 403);
  assert.equal(await code('MAMA60'), 429);
});
test('a price that changed while someone was deciding is never charged without them seeing it', async () => {
  const w = await world(),
    i = await w.item('Agaseke');
  w.env.db.run('UPDATE products SET price=41000 WHERE name=?', i.name);
  const r = await w.give('Agaseke', { expect: 35_000 });
  assert.equal(r.body.error.code, 'changed');
  assert.match(r.body.error.message, /41,000 RWF/);
  assert.equal((await w.give('Agaseke', { expect: 41_000 })).status, 201);
});
test('changing a password needs the old one, and signs out every other device', async () => {
  const w = await world(),
    a = await w.login('aline'),
    b = w.as('phone');
  await b('POST', '/auth/login', { login: 'aline@impano.example', password: 'impano-demo' });
  assert.equal((await b('GET', '/me/registries')).status, 200);
  assert.ok(
    (await a('POST', '/auth/password', { current: 'nope', next: 'a-new-password' })).body.error.fields
      .current,
  );
  assert.equal(
    (await a('POST', '/auth/password', { current: 'impano-demo', next: 'a-new-password' })).status,
    200,
  );
  assert.equal((await a('GET', '/me/registries')).status, 200);
  assert.equal((await b('GET', '/me/registries')).status, 401);
  assert.equal(
    (await w.guest('POST', '/auth/login', { login: 'aline@impano.example', password: 'impano-demo' })).status,
    401,
  );
});
