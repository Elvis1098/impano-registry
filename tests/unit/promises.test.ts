/** What guests and owners are told must be what happens: who gets paid, when money goes back, and how to undo things. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { reconcile } from '../../server/services/ledger';
import { MIN, world } from './helpers';
type W = Awaited<ReturnType<typeof world>>;
const DAY = 1440 * MIN,
  HOODIE = { source: 'custom', name: 'Green hoodie', price: 20_000, seller: 'A stall', group: true };
async function owner(w: W) {
  const c = await w.login('aline'),
    id = (await c('GET', '/me/registries')).body.find((r: any) => r.slug === w.slug).id as string,
    path = `/me/registries/${id}`;
  return {
    c,
    path,
    mine: async (name: string) => (await c('GET', path)).body.items.find((i: any) => i.name.startsWith(name)),
  };
}
const sound = (w: W) => {
  const r = reconcile(w.env);
  assert.ok(r.balanced, JSON.stringify(r));
  assert.equal(w.env.db.get('PRAGMA foreign_key_check'), undefined);
};
const claim = (w: W, id: string, o: object = {}) =>
  w.guest('POST', `/r/${w.slug}/items/${id}/claim`, { name: 'Keza', contact: '0788123456', ...o });

test('a part-paid gift can’t be bought until the owner says where the rest comes from, and is only “used” when it’s paid', async () => {
  const w = await world(),
    o = await owner(w);
  await o.c('POST', `${o.path}/items`, HOODIE);
  const g = await w.give('Green hoodie', { amount: 12_000 });
  await w.settle(g.body.next);
  const pot = (await o.mine('Green hoodie')).fund,
    pay = { amount: 12_000, payee: 'Stall 14', purpose: 'Hoodie', evidence: 'Note 12' },
    ask = (x: object = {}) => o.c('POST', `${o.path}/goals/${pot.id}/payouts`, { ...pay, ...x });
  await o.c('PATCH', `${o.path}/goals/${pot.id}`, { status: 'closed' });
  const no = await ask();
  assert.equal(no.status, 422);
  assert.equal(no.body.error.code, 'short');
  assert.equal((await ask({ topUp: true })).status, 201);
  assert.match(
    w.env.db.get("SELECT body FROM goal_updates WHERE goal_id=? AND body LIKE '%8,000%'", pot.id)?.body ?? '',
    /will pay the last/,
    'givers are told',
  );
  const ad = await w.login('admin'),
    p = (await ad('GET', '/admin/list/goalPayments')).body.find((x: any) => x.goal === 'Green hoodie');
  assert.deepEqual([p.target, p.raised, p.topped, p.seller], [20_000, 12_000, 8_000, 'A stall']);
  await ad('POST', `/admin/goal-payments/${p.id}`, { step: 'decline', text: 'Wrong stall' });
  assert.equal((await ask()).status, 422, 'a declined payment withdraws the promise too');
  sound(w);
});
test('someone who backs out of paying frees the gift at once, and can start again', async () => {
  const w = await world(),
    a = await w.give('Agaseke');
  assert.equal((await w.item('Agaseke')).state, 'reserved');
  const mine = (await w.guest('POST', '/given', { tokens: [a.body.token] })).body;
  assert.equal(mine.pending.length, 1);
  assert.match(mine.pending[0].resume, /^\/sandbox\//);
  assert.equal((await w.guest('POST', `/receipts/${a.body.token}/cancel`, {})).status, 200);
  assert.equal((await w.item('Agaseke')).state, 'available');
  assert.equal((await w.guest('POST', `/receipts/${a.body.token}/cancel`, {})).status, 409);
  const b = await w.give('Agaseke');
  assert.equal(b.status, 201);
  await w.settle(b.body.next);
  assert.equal((await w.item('Agaseke')).state, 'gifted');
  assert.equal((await w.guest('POST', `/receipts/${b.body.token}/cancel`, {})).status, 409, 'paid is paid');
  sound(w);
});
test('money that arrives after a cancel is never lost or taken twice', async () => {
  const w = await world(),
    a = await w.give('Agaseke');
  await w.guest('POST', `/receipts/${a.body.token}/cancel`, {});
  const b = await w.give('Agaseke');
  await w.settle(b.body.next);
  await w.settle(a.body.next);
  const r = (await w.guest('GET', `/receipts/${a.body.token}`)).body;
  assert.ok(['refund_due', 'refunded'].includes(r.status), r.status);
  sound(w);
});
test('a reservation needs a number, stays private if they ask, and the owner can undo it', async () => {
  const w = await world(),
    o = await owner(w),
    i = await w.item('Cast-iron');
  assert.ok((await claim(w, i.id, { contact: '' })).body.error.fields.contact);
  const c = await claim(w, i.id, { anonymous: true });
  let m = await o.mine('Cast-iron');
  assert.deepEqual([m.claim.name, m.claim.contact, m.claim.status], [null, '', 'reserved']);
  assert.ok(!JSON.stringify(await w.reg()).includes('0788123456'));
  assert.equal((await w.guest('POST', '/given', { claims: [c.body.token] })).body.reserved[0].item, m.name);
  assert.equal((await o.c('POST', `${o.path}/items/${i.id}/release`, {})).status, 200);
  assert.equal((await w.item('Cast-iron')).state, 'available');
  assert.equal((await w.guest('GET', `/claims/${c.body.token}`)).body.status, 'released');
  assert.equal((await w.guest('POST', `/claims/${c.body.token}`, { status: 'bought' })).status, 409);
  await claim(w, i.id);
  m = await o.mine('Cast-iron');
  assert.equal(m.claim.name, 'Keza');
  assert.match(m.claim.contact, /788/);
  sound(w);
});
test('getting two of six leaves four, and letting go puts them back', async () => {
  const w = await world(),
    o = await owner(w);
  await o.c('POST', `${o.path}/items`, {
    source: 'custom',
    name: 'Dinner plates',
    price: 4000,
    qty: 6,
    group: true,
  });
  const i = await w.item('Dinner plates');
  assert.equal((await claim(w, i.id, { qty: 7 })).status, 422);
  const c = await claim(w, i.id, { qty: 2 });
  assert.equal(c.status, 201);
  const both = (await w.reg()).items.filter((x: any) => x.name === 'Dinner plates');
  assert.deepEqual(both.map((x: any) => [x.qty, x.state]).sort(), [
    [2, 'claimed'],
    [4, 'available'],
  ]);
  assert.equal((await o.mine('Dinner plates')).fund.target, 16_000);
  await w.guest('POST', `/claims/${c.body.token}`, { status: 'released' });
  const back = (await w.reg()).items.filter((x: any) => x.name === 'Dinner plates');
  assert.deepEqual(
    back.map((x: any) => [x.qty, x.state]),
    [[6, 'available']],
  );
  assert.equal((await o.mine('Dinner plates')).fund.target, 24_000);
  sound(w);
});
test('a gift still short on its date is refunded that day, and the owner is warned first', async () => {
  const w = await world(),
    o = await owner(w);
  await o.c('POST', `${o.path}/items`, HOODIE);
  const g = await w.give('Green hoodie', { amount: 5000 });
  await w.settle(g.body.next);
  const due = (await w.guest('GET', `/receipts/${g.body.token}`)).body.decideBy;
  assert.match(due, /^\d{4}-\d\d-\d\d$/);
  const days = Math.round((Date.parse(due) - w.env.clock.now()) / DAY);
  w.tick((days - 3) * DAY);
  await w.reg();
  assert.equal((await w.item('Green hoodie')).raised, 5000);
  assert.equal(
    w.env.db.all("SELECT 1 FROM notifications WHERE title='Some money will be sent back in a week'").length,
    1,
  );
  await w.reg();
  assert.equal(
    w.env.db.all("SELECT 1 FROM notifications WHERE title='Some money will be sent back in a week'").length,
    1,
    'once',
  );
  w.tick(5 * DAY);
  await w.reg();
  assert.equal((await w.item('Green hoodie')).raised, 0);
  assert.ok(
    ['refund_due', 'refunded'].includes((await w.guest('GET', `/receipts/${g.body.token}`)).body.status),
  );
  sound(w);
});
test('goals keep their own deadline: a gift’s refund date never touches them', async () => {
  const w = await world(),
    before = w.env.db.get<any>(
      "SELECT count(*) n FROM allocations a JOIN goals g ON g.id=a.goal_id WHERE g.kind<>'gift' AND a.status='active'",
    )!.n;
  assert.ok(before > 0);
  w.tick(500 * DAY);
  await w.reg();
  assert.equal(
    w.env.db.get<any>(
      "SELECT count(*) n FROM allocations a JOIN goals g ON g.id=a.goal_id WHERE g.kind<>'gift' AND a.status='active'",
    )!.n,
    before,
  );
  sound(w);
});
test('refunding one person leaves everyone else’s part of the gift alone', async () => {
  const w = await world(),
    i = (await w.reg()).items.find((x: any) => x.source === 'partner' && x.state === 'funding');
  const g = await w.give(i.name, { amount: 1000 });
  await w.settle(g.body.next);
  assert.equal(
    (
      await w.guest('POST', `/receipts/${g.body.token}/problem`, {
        topic: 'I paid twice',
        details: 'Please send it back',
      })
    ).status,
    201,
  );
  const ad = await w.login('admin'),
    d = (await ad('GET', '/admin/list/disputes')).body.find((x: any) => x.details === 'Please send it back');
  assert.equal(d.single, 1);
  assert.equal(d.total, 1000);
  assert.equal(
    (await ad('POST', `/admin/disputes/${d.id}`, { refund: true, resolution: 'Paid twice' })).status,
    200,
  );
  const now = await w.item(i.name);
  assert.deepEqual([now.state, now.raised], ['funding', i.raised]);
  assert.ok(
    ['refund_due', 'refunded'].includes((await w.guest('GET', `/receipts/${g.body.token}`)).body.status),
  );
  sound(w);
});
test('a lost password: one link, sent by a person, used once', async () => {
  const w = await world();
  assert.deepEqual(
    (await w.guest('POST', '/auth/recover', { login: 'nobody@impano.example' })).body,
    (await w.guest('POST', '/auth/recover', { login: 'aline@impano.example' })).body,
  );
  await w.guest('POST', '/auth/recover', { login: 'aline@impano.example' });
  await w.guest('POST', '/auth/recover', { login: 'admin@impano.example' });
  const old = await w.login('aline'),
    ad = await w.login('admin'),
    l = (await ad('GET', '/admin/list/recoveries')).body;
  assert.equal(l.length, 1);
  assert.equal(l[0].email, 'aline@impano.example');
  assert.ok(!('token_hash' in l[0]));
  const first = (await ad('POST', `/admin/recoveries/${l[0].id}`, {})).body.path,
    path = (await ad('POST', `/admin/recoveries/${l[0].id}`, {})).body.path,
    use = (p: string, password = 'a-brand-new-one') =>
      w.as('back')('POST', '/auth/reset', { token: p.split('/').pop(), password });
  assert.equal((await use(first)).status, 409, 'a newer link replaces it');
  assert.equal((await use(path, 'short')).status, 422);
  assert.equal((await use(path)).status, 200);
  assert.equal((await use(path)).status, 409);
  assert.equal((await old('GET', '/me/registries')).status, 401, 'signed out everywhere');
  assert.equal(
    (await w.guest('POST', '/auth/login', { login: 'aline@impano.example', password: 'impano-demo' })).status,
    401,
  );
  assert.equal(
    (await w.guest('POST', '/auth/login', { login: 'aline@impano.example', password: 'a-brand-new-one' }))
      .status,
    200,
  );
});
test('a sign-in link runs out after a day', async () => {
  const w = await world();
  await w.guest('POST', '/auth/recover', { login: 'aline@impano.example' });
  const ad = await w.login('admin'),
    id = (await ad('GET', '/admin/list/recoveries')).body[0].id,
    path = (await ad('POST', `/admin/recoveries/${id}`, {})).body.path;
  w.tick(25 * 60 * MIN);
  assert.equal(
    (await w.guest('POST', '/auth/reset', { token: path.split('/').pop(), password: 'a-brand-new-one' }))
      .status,
    409,
  );
});
test('pictures from other sites or typed into the page are never stored on a gift', async () => {
  const w = await world(),
    o = await owner(w);
  for (const image of ['https://evil.example/track.png', 'data:image/png;base64,AAAA'])
    assert.equal(
      (await o.c('POST', `${o.path}/items`, { source: 'custom', name: 'Ball', image })).status,
      422,
    );
});
