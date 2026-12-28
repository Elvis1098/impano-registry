import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseLink, parsePrice } from '../../server/services/link-meta';
import { fetchLink, isPublic } from '../../server/node/fetch-link';
test('reads schema.org product data first', () => {
  const m = parseLink(
    '<title>x</title><script type="application/ld+json">{"@graph":[{"@type":"Product","name":"Kettle &amp; cup","image":["/k.jpg"],"offers":{"price":"49.90","priceCurrency":"EUR"}}]}</script>',
    'https://www.shop.example/p/1',
  );
  assert.deepEqual(
    [m.name, m.image, m.price, m.currency, m.retailer],
    ['Kettle & cup', 'https://www.shop.example/k.jpg', 49.9, 'EUR', 'shop.example'],
  );
});
test('falls back to Open Graph, then the title', () => {
  const m = parseLink(
    `<meta content='Lamp' property='og:title'><meta property="product:price:amount" content="54000"><meta property="product:price:currency" content="RWF">`,
    'https://a.example',
  );
  assert.deepEqual([m.name, m.price, m.currency], ['Lamp', 54000, 'RWF']);
  assert.equal(parseLink('<title> Rug </title>', 'https://a.example').price, null);
  assert.throws(() => parseLink('', 'https://a.example'));
});
test('understands both number styles', () => {
  assert.deepEqual(['1,299.00', '1.299,00', '45 000', 'RWF 45,000', 'free'].map(parsePrice), [
    1299,
    1299,
    45000,
    45000,
    null,
  ]);
});
test('drops images that aren’t https', () =>
  assert.equal(
    parseLink('<title>a</title><meta property="og:image" content="javascript:alert(1)">', 'https://a.example')
      .image,
    '',
  ));
test('refuses private and tunnelled addresses', () => {
  for (const ip of [
    '127.0.0.1',
    '10.1.2.3',
    '169.254.169.254',
    '192.168.0.1',
    '172.20.0.1',
    '100.64.0.1',
    '0.0.0.0',
    '::1',
    'fd00::1',
    'fe80::1',
    '::ffff:127.0.0.1',
    '2002:7f00:1::',
  ])
    assert.equal(isPublic(ip), false, ip);
  for (const ip of ['8.8.8.8', '2606:4700::1111']) assert.equal(isPublic(ip), true, ip);
});
test('refuses to fetch internal services, directly or by redirect', async () => {
  for (const u of [
    'http://127.0.0.1/',
    'http://localhost/',
    'http://[::1]/',
    'http://example.com:6379/',
    'file:///etc/passwd',
  ])
    await assert.rejects(fetchLink(u), u);
  const seen: string[] = [];
  await assert.rejects(
    fetchLink('https://ok.example/', async (u) => {
      seen.push(u.href);
      return { status: 302, location: 'http://ok.example:8080/admin', html: '' };
    }),
  );
  assert.equal(seen.length, 1);
});
