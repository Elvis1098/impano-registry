import assert from 'node:assert/strict'; import { test } from 'node:test';
import { reconcile } from '../../server/services/ledger'; import { applyPaymentEvent } from '../../server/services/gifting'; import { MIN, world } from './helpers';
test('a part-gift raises the total only once it is paid', async () => {
  const w = await world(), g = await w.give('Double-door fridge', { amount: 50_000 }); assert.equal(g.status, 201);
  let i = await w.item('Double-door fridge'); assert.deepEqual([i.raised, i.held, i.remaining], [650_000, 50_000, 150_000]);
  await w.settle(g.body.next); i = await w.item('Double-door fridge'); assert.deepEqual([i.raised, i.held, i.remaining, i.state], [700_000, 0, 150_000, 'funding']);
});
test('a gift can’t be overfunded, even by two people paying at once', async () => {
  const w = await world(); assert.equal((await w.give('Double-door fridge', { amount: 200_001 })).body.error.code, 'too_much');
  const [a, b] = await Promise.all([w.give('Double-door fridge', { amount: 150_000 }), w.give('Double-door fridge', { amount: 150_000 })]);
  assert.deepEqual([a.status, b.status].sort(), [201, 422]);
});
test('contributions below the minimum are refused, except to finish a gift', async () => {
  const w = await world(); assert.equal((await w.give('Double-door fridge', { amount: 500 })).body.error.code, 'too_little');
  await w.settle((await w.give('Double-door fridge', { amount: 199_000 })).body.next); const last = await w.give('Double-door fridge', { amount: 1_000 }); assert.equal(last.status, 201); await w.settle(last.body.next);
  const i = await w.item('Double-door fridge'); assert.equal(i.state, 'gifted'); assert.equal(i.orderStatus, 'awaiting_retailer', 'funded gifts go to the shop, they are not yet bought');
});
test('the same single gift can’t be sold twice', async () => {
  const w = await world(), a = await w.give('Agaseke'); assert.equal(a.status, 201); assert.equal((await w.give('Agaseke')).body.error.code, 'held');
  await w.settle(a.body.next); assert.equal((await w.give('Agaseke')).body.error.code, 'gone');
});
test('an unfinished checkout frees the gift after 15 minutes', async () => {
  const w = await world(); await w.give('Agaseke'); assert.equal((await w.item('Agaseke')).state, 'reserved'); w.tick(16 * MIN); assert.equal((await w.item('Agaseke')).state, 'available');
});
test('a declined payment charges nothing and frees the gift', async () => {
  const w = await world(), a = await w.give('Agaseke'); await w.settle(a.body.next, 'decline'); assert.equal((await w.item('Agaseke')).state, 'available'); assert.equal((await w.guest('GET', `/receipts/${a.body.token}`)).body.status, 'failed');
});
test('a provider event delivered three times counts once', async () => {
  const w = await world(), g = await w.give('Double-door fridge', { amount: 10_000 }), h = await w.pay.simulate(g.body.next.split('/').pop(), 'approve');
  for (let k = 0; k < 3; k++) { const r = await w.app.fetch(new Request('http://impano.test/api/webhooks/payments/sandbox', { method: 'POST', body: h.body, headers: { 'x-signature': h.signature } })); assert.equal(r.status, 200); }
  assert.equal((await w.item('Double-door fridge')).raised, 660_000); assert.ok(reconcile(w.env).balanced);
});
test('forged and wrong-amount payment events are refused', async () => {
  const w = await world(), g = await w.give('Double-door fridge', { amount: 10_000 }), ref = g.body.next.split('/').pop();
  const r = await w.app.fetch(new Request('http://impano.test/api/webhooks/payments/sandbox', { method: 'POST', body: JSON.stringify({ eventId: 'x', providerRef: ref, type: 'succeeded' }), headers: { 'x-signature': 'nope' } })); assert.equal(r.status, 401);
  assert.throws(() => applyPaymentEvent(w.env, { eventId: 'y', providerRef: ref, type: 'succeeded', amount: 100 }), /mismatch/); assert.equal((await w.item('Double-door fridge')).raised, 650_000);
});
test('a late payment counts if the gift is still free', async () => {
  const w = await world(), a = await w.give('Agaseke'), ref = a.body.next.split('/').pop(); w.tick(20 * MIN); await w.item('Agaseke');
  applyPaymentEvent(w.env, { eventId: 'late1', providerRef: ref, type: 'succeeded' }); assert.equal((await w.guest('GET', `/receipts/${a.body.token}`)).body.status, 'confirmed'); assert.equal((await w.item('Agaseke')).state, 'gifted');
});
test('a late payment is refunded if someone else has given it', async () => {
  const w = await world(), a = await w.give('Agaseke'), ref = a.body.next.split('/').pop(); w.tick(20 * MIN); await w.settle((await w.give('Agaseke')).body.next);
  applyPaymentEvent(w.env, { eventId: 'late2', providerRef: ref, type: 'succeeded' }); assert.equal((await w.guest('GET', `/receipts/${a.body.token}`)).body.status, 'refund_due'); assert.ok(reconcile(w.env).balanced);
});
test('the price is fixed once someone has paid towards a gift', async () => {
  const w = await world(), i = await w.item('Double-door fridge'); w.env.db.run('UPDATE products SET price=999000 WHERE name=?', i.name); assert.equal((await w.item('Double-door fridge')).total, 850_000);
});
test('an external gift can be reserved by one person only', async () => {
  const w = await world(), i = await w.item('Cast-iron'), p = `/r/${w.slug}/items/${i.id}`; const a = await w.guest('POST', `${p}/claim`, { name: 'Jo' }); assert.equal(a.status, 201);
  assert.equal((await w.guest('POST', `${p}/claim`, { name: 'Sam' })).status, 409); assert.equal((await w.guest('POST', `${p}/gift`, { name: 'Sam', method: 'card', preference: 'specific' })).status, 409, 'we never take money for external gifts');
  await w.guest('POST', `/claims/${a.body.token}`, { status: 'released' }); assert.equal((await w.item('Cast-iron')).state, 'available');
});
