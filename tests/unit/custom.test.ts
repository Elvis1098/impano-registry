import assert from 'node:assert/strict';
import { test } from 'node:test';
import { reconcile } from '../../server/services/ledger';
import { MIN, world } from './helpers';
type W = Awaited<ReturnType<typeof world>>;
const HOODIE = {
  source: 'custom',
  name: 'Green hoodie',
  about: 'The heavy cotton one',
  price: 20_000,
  seller: 'A stall in Kimironko',
  group: true,
  note: 'Size M',
};
async function owner(w: W) {
  const c = await w.login('aline'),
    id = (await c('GET', '/me/registries')).body.find((r: any) => r.slug === w.slug).id as string;
  return {
    c,
    id,
    path: `/me/registries/${id}`,
    add: async (o: object) => c('POST', `/me/registries/${id}/items`, o),
    mine: async (name: string) =>
      (await c('GET', `/me/registries/${id}`)).body.items.find((i: any) => i.name === name),
  };
}
const sound = (w: W) => {
  const r = reconcile(w.env);
  assert.ok(r.balanced, JSON.stringify(r));
  assert.equal(w.env.db.get('PRAGMA foreign_key_check'), undefined);
};
const claim = (w: W, id: string) =>
  w.guest('POST', `/r/${w.slug}/items/${id}/claim`, { name: 'Keza', contact: '0788123456' });

test('a custom gift needs only a name, and says so when nobody knows the price', async () => {
  const w = await world(),
    o = await owner(w),
    a = await o.add({ source: 'custom', name: 'A football' });
  assert.equal(a.status, 201);
  assert.equal(a.body.price, 0);
  const i = await w.item('A football');
  assert.deepEqual([i.source, i.state, i.group, i.pot, i.url], ['custom', 'available', false, null, null]);
  assert.equal((await o.add({ source: 'custom', name: ' ' })).body.error.fields.name, 'Name this gift.');
  assert.ok(
    (await o.add({ source: 'custom', name: 'Ball', group: true })).body.error.fields.price,
    'nobody can chip in towards an unknown price',
  );
  assert.equal((await o.add({ source: 'custom', name: 'Ball', url: 'javascript:alert(1)' })).status, 422);
  assert.equal((await o.add({ source: 'external', name: 'Ball', price: 9000 })).status, 422);
  assert.equal(
    (
      await w.guest('POST', `/r/${w.slug}/items/${i.id}/gift`, {
        name: 'T',
        preference: 'specific',
        method: 'momo',
        phone: '0788123456',
        amount: 5000,
      })
    ).status,
    409,
    'there’s nothing to pay here',
  );
  sound(w);
});
test('one guest buys it, and nobody can then pay towards it', async () => {
  const w = await world(),
    o = await owner(w);
  await o.add(HOODIE);
  await o.c('PATCH', o.path, { handover: 'Leave it with my sister' });
  const i = await w.item('Green hoodie');
  assert.ok(
    !JSON.stringify(await w.reg()).includes('my sister'),
    'only the person buying it is told where it goes',
  );
  const c = await claim(w, i.id);
  assert.equal(c.status, 201);
  const r = (await w.guest('GET', `/claims/${c.body.token}`)).body;
  assert.equal(r.handover, 'Leave it with my sister');
  assert.equal(r.source, 'custom');
  assert.equal((await w.give('Green hoodie', { amount: 5000 })).status, 409);
  assert.equal((await claim(w, i.id)).status, 409);
  assert.equal((await w.item('Green hoodie')).state, 'claimed');
  await w.guest('POST', `/claims/${c.body.token}`, { status: 'released' });
  assert.equal((await w.item('Green hoodie')).state, 'available');
  assert.equal((await w.give('Green hoodie', { amount: 5000 })).status, 201);
  sound(w);
});
test('friends chip in, the owner names the shop, and it’s only bought once we’ve paid it', async () => {
  const w = await world(),
    o = await owner(w);
  await o.add(HOODIE);
  const goals = (await w.reg()).goals.length,
    id = (await w.item('Green hoodie')).id;
  const a = await w.give('Green hoodie', { amount: 5000, expect: 5000 });
  assert.equal((await claim(w, id)).status, 409, 'a payment under way counts');
  await w.settle(a.body.next);
  let i = await w.item('Green hoodie');
  assert.deepEqual([i.state, i.raised, i.remaining, i.group], ['funding', 5000, 15_000, true]);
  assert.ok(!('id' in i.pot));
  assert.equal((await claim(w, id)).status, 409);
  assert.equal((await w.reg()).goals.length, goals, 'a gift’s pot is never listed as a goal');
  const pot = (await o.mine('Green hoodie')).fund;
  assert.equal((await w.guest('GET', `/r/${w.slug}/goals/${pot.id}`)).status, 404);
  assert.equal(
    (
      await w.guest('POST', `/r/${w.slug}/goals/${pot.id}/give`, {
        name: 'T',
        preference: 'specific',
        method: 'momo',
        phone: '0788123456',
        amount: 5000,
      })
    ).status,
    404,
  );
  assert.equal((await o.c('PATCH', `${o.path}/items/${id}`, { name: 'A phone' })).status, 409);
  assert.equal((await o.c('PATCH', `${o.path}/items/${id}`, { group: false })).status, 409);
  assert.equal((await o.c('PATCH', `${o.path}/goals/${pot.id}`, { title: 'A phone' })).status, 409);
  assert.equal((await o.c('DELETE', `${o.path}/goals/${pot.id}`)).status, 409);
  assert.equal(
    (await o.c('PATCH', `${o.path}/items/${id}`, { price: 18_000, note: 'Size L' })).body.remaining,
    13_000,
  );
  assert.equal(
    (
      await o.c('POST', `${o.path}/goals/${pot.id}/payouts`, {
        amount: 5000,
        payee: 'Stall',
        purpose: 'Hoodie',
        evidence: 'inv 1',
      })
    ).status,
    409,
    'still collecting',
  );
  const b = await w.give('Green hoodie', { expect: 13_000 });
  await w.settle(b.body.next);
  i = await w.item('Green hoodie');
  assert.deepEqual([i.state, i.pot.state, i.raised], ['gifted', 'reached', 18_000]);
  const r = (await w.guest('GET', `/receipts/${b.body.token}`)).body;
  assert.deepEqual([r.custom, r.itemId, r.payouts.length, r.elsewhere], [true, id, 0, false]);
  assert.equal(
    (
      await o.c('POST', `${o.path}/goals/${pot.id}/payouts`, {
        amount: 18_000,
        payee: 'Kimironko stall 14',
        purpose: 'Green hoodie',
        evidence: 'Till note 12',
      })
    ).status,
    201,
  );
  const ad = await w.login('admin'),
    p = (await ad('GET', '/admin/list/goalPayments')).body.find((x: any) => x.goal === 'Green hoodie');
  assert.equal(p.kind, 'gift');
  await ad('POST', `/admin/goal-payments/${p.id}`, { step: 'approve', text: '' });
  assert.equal((await w.item('Green hoodie')).pot.state, 'reached', 'approved isn’t paid');
  await ad('POST', `/admin/goal-payments/${p.id}`, { step: 'paid', text: 'TR-1' });
  assert.equal((await w.item('Green hoodie')).pot.state, 'used');
  assert.equal(
    (await w.guest('GET', `/receipts/${b.body.token}`)).body.payouts[0].payee,
    'Kimironko stall 14',
  );
  sound(w);
});
test('money for a custom gift moves under the same consent, and is counted with gifts', async () => {
  const w = await world(),
    o = await owner(w);
  await o.add(HOODIE);
  const before = (await o.c('GET', `${o.path}/money`)).body.totals;
  const a = await w.give('Green hoodie', { amount: 6000, preference: 'flexible' }),
    b = await w.give('Green hoodie', { amount: 4000 });
  await w.settle(a.body.next);
  await w.settle(b.body.next);
  const m = (await o.c('GET', `${o.path}/money`)).body,
    s = m.sources.find((x: any) => x.name === 'Green hoodie'),
    to = m.targets.find((x: any) => x.name.startsWith('Double-door'));
  assert.equal(m.totals.gifts, before.gifts + 10_000);
  assert.equal(m.totals.goals, before.goals);
  assert.deepEqual([s.gift, s.canMove, s.canAsk], [true, 6000, 4000]);
  assert.equal(m.targets.find((x: any) => x.name === 'Green hoodie').remaining, 10_000);
  const move = {
      from: { kind: 'goal', id: s.id },
      to: { kind: 'item', id: to.id },
      amount: 6000,
      ask: false,
      reason: '',
    },
    plan = (await o.c('POST', `${o.path}/moves/preview`, move)).body;
  assert.equal((await o.c('POST', `${o.path}/moves`, { ...move, stamp: plan.stamp })).status, 201);
  assert.equal((await w.item('Green hoodie')).raised, 4000);
  const id = (await w.item('Green hoodie')).id;
  assert.equal((await o.c('DELETE', `${o.path}/items/${id}`)).body.error.code, 'has_money');
  assert.equal((await o.c('DELETE', `${o.path}/items/${id}?money=keep`)).status, 200);
  assert.equal((await w.guest('GET', `/receipts/${b.body.token}`)).body.status, 'refund_due');
  sound(w);
});
test('chipping in can be switched on and off while nobody has given', async () => {
  const w = await world(),
    o = await owner(w),
    x = await o.mine('Cast-iron casserole, 26 cm');
  assert.equal(x.group, false);
  assert.equal((await o.c('PATCH', `${o.path}/items/${x.id}`, { group: true })).body.group, true);
  assert.equal((await o.c('PATCH', `${o.path}/items/${x.id}`, { group: false })).body.group, false);
  assert.equal((await claim(w, x.id)).status, 201);
  await o.add(HOODIE);
  const id = (await o.mine('Green hoodie')).id;
  await o.c('PATCH', `${o.path}/items/${id}`, { price: null, group: false });
  assert.equal((await w.item('Green hoodie')).price, 0);
  const g = await w.give('Green hoodie', { amount: 500 });
  assert.equal(g.status, 409);
  w.tick(20 * MIN);
  sound(w);
});
