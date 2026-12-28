import assert from 'node:assert/strict';
import { test } from 'node:test';
import { world } from './helpers';
test('guests never see an address, phone number, owner id or who gave how much', async () => {
  const w = await world(),
    t = JSON.stringify(await w.reg());
  for (const s of ['+2507', 'KG 11 Ave', 'delivery_', 'owner_id', 'contact', '"token"'])
    assert.ok(!t.includes(s), `leaks ${s}`);
});
test('anonymous names are hidden from guests and from the owner', async () => {
  const w = await world(),
    aline = await w.login('aline');
  await w.settle(
    (await w.give('Agaseke', { name: 'Secret Admirer', anonymous: true, message: 'From a friend' })).body
      .next,
  );
  const id = w.env.db.get('SELECT id FROM registries WHERE slug=?', w.slug)!.id;
  for (const x of [
    await w.reg(),
    (await aline('GET', `/me/registries/${id}`)).body,
    (await aline('GET', '/auth/notifications')).body,
  ])
    assert.ok(!JSON.stringify(x).includes('Secret Admirer'));
});
test('private registries need the right code, and never appear in search', async () => {
  const w = await world();
  assert.equal((await w.guest('GET', '/r/mamas-sixtieth')).body.error.code, 'code_required');
  assert.equal(
    (await w.guest('GET', '/r/mamas-sixtieth', undefined, { 'x-registry-code': 'WRONG1' })).body.error.code,
    'wrong_code',
  );
  assert.equal(
    (await w.guest('GET', '/r/mamas-sixtieth', undefined, { 'x-registry-code': 'mama60' })).status,
    200,
  );
  assert.deepEqual((await w.guest('GET', '/registries/search?q=mama')).body, []);
});
test('each role is kept to its own area', async () => {
  const w = await world(),
    shop = await w.login('shop'),
    aline = await w.login('aline');
  for (const p of ['/admin/overview', '/admin/list/users', '/admin/retailers', '/admin/commissions']) {
    assert.equal((await w.guest('GET', p)).status, 401);
    assert.equal((await shop('GET', p)).status, 403);
    assert.equal((await aline('GET', p)).status, 403);
  }
  assert.equal((await aline('GET', '/retailer')).status, 403);
  assert.equal((await w.guest('GET', '/me/registries')).status, 401);
  const other = w.env.db.get(
    "SELECT o.id FROM orders o JOIN retailers r ON r.id=o.retailer_id JOIN users u ON u.email='shop@impano.example' WHERE o.retailer_id<>u.retailer_id",
  )!.id;
  assert.equal((await shop('POST', `/retailer/orders/${other}/accept`, {})).status, 404);
  const theirs = w.env.db.get("SELECT id FROM registries WHERE slug='grace-and-olivier'")!.id;
  assert.equal((await aline('GET', `/me/registries/${theirs}`)).status, 404);
});
test('an applicant’s products stay hidden until the shop is approved', async () => {
  const w = await world(),
    admin = await w.login('admin'),
    s = w.as('new');
  assert.equal(
    (
      await s('POST', '/auth/retailer-application', {
        business: 'Test Shop',
        tagline: 'Things',
        location: 'Kigali',
        name: 'T',
        login: '0788555444',
        password: 'longenough',
      })
    ).status,
    201,
  );
  assert.equal(
    (
      await s('POST', '/retailer/products', {
        name: 'Zebra stool',
        description: '',
        category: 'living',
        price: 20000,
        stock: 3,
        image: '',
        status: 'active',
      })
    ).status,
    201,
  );
  const seen = async () => (await w.guest('GET', '/products?q=zebra')).body.length;
  assert.equal(await seen(), 0);
  const id = w.env.db.get("SELECT id FROM retailers WHERE name='Test Shop'")!.id;
  await admin('POST', `/admin/retailers/${id}/status`, { status: 'active' });
  assert.equal(await seen(), 1);
});
test('requests from another site are refused', async () => {
  const w = await world();
  assert.equal(
    (
      await w.guest(
        'POST',
        '/auth/login',
        { login: 'a@b.co', password: 'x' },
        { origin: 'https://evil.example' },
      )
    ).status,
    403,
  );
});
