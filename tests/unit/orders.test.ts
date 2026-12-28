import assert from 'node:assert/strict';
import { test } from 'node:test';
import { reconcile } from '../../server/services/ledger';
import { world } from './helpers';
async function funded(w: Awaited<ReturnType<typeof world>>) {
  const g = await w.give('Double-door fridge', { amount: 200_000 });
  await w.settle(g.body.next);
  const o = w.env.db.get(
    'SELECT * FROM orders WHERE item_id=? ORDER BY created_at DESC',
    (await w.item('Double-door fridge')).id,
  )!;
  return { o, token: g.body.token as string };
}
test('an order moves through the shop to delivery, and only then earns commission', async () => {
  const w = await world(),
    shop = await w.login('shop'),
    { o, token } = await funded(w),
    before = reconcile(w.env).commission;
  assert.equal((await shop('POST', `/retailer/orders/${o.id}/deliver`, {})).status, 409, 'can’t skip steps');
  for (const s of ['accept', 'dispatch'])
    assert.equal((await shop('POST', `/retailer/orders/${o.id}/${s}`, {})).status, 200);
  assert.equal(reconcile(w.env).commission, before);
  await shop('POST', `/retailer/orders/${o.id}/deliver`, {});
  const r = reconcile(w.env);
  assert.equal(r.commission - before, 42_500, '5% of 850,000');
  assert.ok(r.balanced);
  assert.equal((await w.guest('GET', `/receipts/${token}`)).body.orderStatus, 'delivered');
});
test('when a shop declines, specific money is refunded and flexible money waits for the owner', async () => {
  const w = await world(),
    shop = await w.login('shop'),
    admin = await w.login('admin'),
    stock = () =>
      w.env.db.get<{ stock: number }>("SELECT stock FROM products WHERE name LIKE 'Double-door%'")!.stock,
    s0 = stock(),
    { o } = await funded(w);
  assert.equal(stock(), s0 - 1);
  assert.equal(
    (await shop('POST', `/retailer/orders/${o.id}/decline`, { note: '' })).status,
    409,
    'a reason is needed',
  );
  assert.equal(
    (await shop('POST', `/retailer/orders/${o.id}/decline`, { note: 'Out of stock' })).status,
    200,
  );
  assert.equal(stock(), s0);
  const due = w.env.db.all('SELECT * FROM refunds WHERE order_id=?', o.id);
  assert.equal(due.length, 3);
  assert.equal(
    due.reduce((n, x) => n + x.amount, 0),
    350_000,
  );
  assert.equal(
    w.env.db.get("SELECT sum(amount) n FROM allocations WHERE kind='waiting' AND status='active'")!.n,
    500_000,
  );
  for (const f of due) assert.equal((await admin('POST', `/admin/refunds/${f.id}`, {})).status, 200);
  assert.equal((await admin('POST', `/admin/refunds/${due[0]!.id}`, {})).status, 409, 'never refunded twice');
  assert.equal(w.env.db.get('SELECT status FROM orders WHERE id=?', o.id)!.status, 'refunded');
  assert.equal((await w.item('Double-door fridge')).state, 'available');
  assert.ok(reconcile(w.env).balanced);
});
test('a funded gift waits for a delivery address, then goes to the shop by itself', async () => {
  const w = await world(),
    aline = await w.login('aline');
  w.env.db.run("UPDATE registries SET delivery_area='' WHERE slug=?", w.slug);
  const { o } = await funded(w),
    st = () => w.env.db.get('SELECT status, hold_reason FROM orders WHERE id=?', o.id)!;
  assert.deepEqual({ ...st() }, { status: 'fully_funded', hold_reason: 'address' });
  const id = w.env.db.get('SELECT id FROM registries WHERE slug=?', w.slug)!.id;
  assert.equal(
    (
      await aline('PATCH', `/me/registries/${id}`, {
        delivery: { name: 'Aline', phone: '0788000111', area: 'Remera', notes: '' },
      })
    ).status,
    200,
  );
  assert.equal(st().status, 'awaiting_retailer');
});
test('the most specific commission rate wins and is locked when the order is placed', async () => {
  const w = await world(),
    admin = await w.login('admin'),
    shopId = w.env.db.get("SELECT retailer_id id FROM products WHERE name LIKE 'Double-door%'")!.id;
  await admin('POST', '/admin/commissions', { retailerId: '', category: 'appliances', bps: 300 });
  await admin('POST', '/admin/commissions', { retailerId: shopId, category: 'appliances', bps: 250 });
  const { o } = await funded(w);
  assert.equal(w.env.db.get('SELECT commission_bps b FROM orders WHERE id=?', o.id)!.b, 250);
  await admin('POST', '/admin/commissions', { retailerId: shopId, category: 'appliances', bps: 900 });
  assert.equal(w.env.db.get('SELECT commission_bps b FROM orders WHERE id=?', o.id)!.b, 250);
});
test('an open problem holds back the shop’s payout', async () => {
  const w = await world(),
    shop = await w.login('shop'),
    admin = await w.login('admin'),
    { o, token } = await funded(w);
  for (const s of ['accept', 'dispatch', 'deliver']) await shop('POST', `/retailer/orders/${o.id}/${s}`, {});
  const ready = async () => (await shop('GET', '/retailer')).body.ready,
    a = await ready();
  assert.equal(
    (
      await w.guest('POST', `/receipts/${token}/problem`, {
        topic: 'It hasn’t arrived',
        details: 'Nothing yet',
      })
    ).status,
    201,
  );
  assert.equal(await ready(), a - 807_500);
  const d = w.env.db.get('SELECT id FROM disputes WHERE order_id=?', o.id)!.id;
  await admin('POST', `/admin/disputes/${d}`, { resolution: 'Found it', refund: false });
  assert.equal(await ready(), a);
  assert.equal(
    (await admin('POST', `/admin/retailers/${o.retailer_id}/payout`, { reference: 'BK-1' })).status,
    200,
  );
  assert.equal(await ready(), 0);
  assert.ok(reconcile(w.env).balanced);
  assert.equal(
    (await admin('POST', `/admin/orders/${o.id}/cancel`, { reason: 'x' })).status,
    409,
    'paid-out orders can’t be cancelled silently',
  );
});
