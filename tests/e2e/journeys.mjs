// Walks the nine core journeys in a real browser, on a phone and on a desktop, against a throwaway database.
import assert from 'node:assert/strict';
import { runAll } from './harness.mjs';
await runAll(async ({ base, person, look, step, signIn, pay }) => {
  const owner = await person('owner');
  await owner.goto(`${base}/`);
  await look(owner, 'home');
  await owner.getByRole('link', { name: 'Create a registry' }).first().click();
  await owner.getByRole('button', { name: 'Wedding' }).click();
  await owner.getByRole('button', { name: 'Continue' }).click();
  await owner.getByText('Give your registry a title.').waitFor();
  await look(owner, 'create-errors');
  await owner.getByLabel('Title').fill('Diane & Yves');
  await owner.getByLabel('Who are the gifts for?').fill('Diane & Yves');
  await owner.getByLabel('Date').fill('2027-08-14');
  await owner.getByRole('button', { name: 'Continue' }).click();
  for (const g of ['Double-door fridge', 'Gooseneck kettle', 'Round brass mirror']) {
    await owner.getByPlaceholder('Search gifts or shops').fill(g);
    await owner
      .getByRole('button', { name: new RegExp(`Add.*${g}`) })
      .first()
      .click();
  }
  await owner.getByRole('button', { name: 'Paste a link' }).click();
  await owner.getByLabel('Product link').fill('shop.example/pot');
  await owner.getByRole('button', { name: 'Add link' }).click();
  await owner.getByRole('dialog').getByLabel('What is it?').fill('Red cast-iron pot');
  await owner.getByRole('dialog').getByRole('textbox', { name: 'Price' }).fill('74000');
  await look(owner, 'link-details');
  await owner.getByRole('button', { name: 'Add to my list' }).click();
  await owner.getByPlaceholder('Search gifts or shops').fill('');
  await owner.getByText('4 gifts').first().waitFor();
  await look(owner, 'choose-gifts');
  await owner.getByRole('button', { name: 'Continue' }).click();
  await owner.getByLabel('Your name', { exact: true }).fill('Diane Mukamana');
  await owner.getByLabel('Phone number or email').fill('0788 222 333');
  await owner.getByLabel('Password').fill('a-long-password');
  await look(owner, 'privacy-and-account');
  await owner.getByRole('button', { name: 'Publish my registry' }).click();
  await owner.waitForURL(/tab=share/);
  await owner.getByText('It’s ready. Send it out!').waitFor();
  step('1 registry created, 2 products added');
  await look(owner, 'share');
  const wa = await owner
      .getByRole('link', { name: /WhatsApp/ })
      .first()
      .getAttribute('href'),
    link = decodeURIComponent(wa).match(/https?:\/\/localhost[^\s]+\/r\/[\w-]+/)[0];
  assert.match(wa, /^https:\/\/(wa\.me|api\.whatsapp)/);
  step(`3 shared as ${link}`);
  const v1 = await person('visitor 1');
  await v1.goto(link);
  await v1.getByRole('heading', { name: 'Diane & Yves', level: 1 }).waitFor();
  await look(v1, 'registry');
  step('4 visitor opens it, no account');
  await v1.getByRole('link', { name: /Gooseneck kettle/ }).click();
  await look(v1, 'gift');
  await v1.getByRole('dialog').getByRole('button', { name: 'Continue with 38,000 RWF' }).click();
  await v1.waitForURL(/give/);
  await v1.getByRole('button', { name: /^Pay / }).click();
  await v1.getByText('Tell them who it’s from.').waitFor();
  await look(v1, 'pay-errors');
  await v1.getByLabel('Your name').fill('Auntie Rose');
  await v1.getByLabel(/A message/).fill('For slow mornings.');
  await v1.getByLabel(/number/).fill('0788123456');
  await v1.getByRole('button', { name: /^Pay / }).click();
  await v1.waitForURL(/sandbox/);
  await v1.getByRole('button', { name: 'Decline payment' }).click();
  await v1.getByText('The payment didn’t go through').waitFor();
  await look(v1, 'declined');
  await v1.getByRole('link', { name: 'Try again' }).click();
  await v1.getByText('That payment didn’t go through').waitFor();
  assert.deepEqual(
    [await v1.getByLabel('Your name').inputValue(), await v1.getByLabel(/A message/).inputValue()],
    ['Auntie Rose', 'For slow mornings.'],
  );
  await look(v1, 'try-again');
  await pay(v1);
  await v1.getByText('Murakoze! Thank you').waitFor();
  await look(v1, 'receipt');
  step('5 whole gift bought, after a declined first try');
  const v2 = await person('visitor 2');
  await v2.goto(link);
  await v2.getByRole('link', { name: /Double-door fridge/ }).click();
  await look(v2, 'group-gift');
  await v2
    .getByRole('dialog')
    .getByRole('radio', { name: /^Part of it/ })
    .check();
  await v2
    .getByRole('dialog')
    .getByRole('button', { name: /^50,000/ })
    .click();
  await v2.getByRole('dialog').getByRole('button', { name: 'Continue with 50,000 RWF' }).click();
  await v2.waitForURL(/give/);
  await v2.getByLabel('Your name').fill('The choir');
  await v2.getByLabel(/number/).fill('0789000111');
  await look(v2, 'pay-part');
  await pay(v2);
  await v2.getByText(/You’ve given 50,000/).waitFor();
  await look(v2, 'part-receipt');
  step('6 part of a gift given');
  await v2.goto(link);
  await v2.getByText('50,000 RWF').first().waitFor();
  await v2.getByText('800,000 RWF to go').first().waitFor();
  await v2.getByText('For slow mornings.').waitFor();
  await look(v2, 'registry-after');
  step('7 registry shows both');
  const v3 = await person('visitor 3');
  await v3.goto(link);
  await v3.getByRole('link', { name: /Round brass mirror/ }).click();
  const small = v3.getByRole('dialog');
  await small.getByRole('radio', { name: /^Part of it/ }).check();
  await small.getByLabel('Or type any amount').fill('100');
  await small.getByRole('button', { name: /^Continue/ }).click();
  await small
    .getByText(/500 RWF/)
    .last()
    .waitFor();
  await look(v3, 'small-gift-too-little');
  await small.getByLabel('Or type any amount').fill('3000');
  await small.getByRole('button', { name: 'Continue with 3,000 RWF' }).click();
  await v3.getByLabel('Your name').fill('A classmate');
  await v3
    .getByRole('switch', { name: /without showing/ })
    .or(v3.getByLabel(/without showing/))
    .first()
    .click({ force: true });
  await v3.getByLabel(/number/).fill('0789000222');
  await pay(v3);
  await v3.getByText(/You’ve given 3,000/).waitFor();
  await v3.goto(link);
  await v3.getByText('65,000 RWF to go').first().waitFor();
  assert.equal(await v3.getByText('A classmate').count(), 0);
  await v3.getByRole('link', { name: /Round brass mirror/ }).click();
  await small.getByRole('radio', { name: /^Everything that’s left/ }).check();
  await small.getByRole('button', { name: 'Continue with 65,000 RWF' }).click();
  await v3.getByLabel('Your name').fill('Cousin Sam');
  await v3.getByLabel(/number/).fill('0789000222');
  await pay(v3);
  await v3.getByText(/Your 65,000 RWF helped give/).waitFor();
  await v3.goto(link);
  await v3.locator('.given', { hasText: 'Round brass mirror' }).waitFor();
  await look(v3, 'small-gift-finished');
  step('a small gift is given in two parts, one of them anonymous');
  await owner.goto(`${base}/me`);
  await owner.getByRole('link', { name: 'Add address' }).click();
  await owner.getByLabel('Who should they ask for?').fill('Diane');
  await owner.locator('form').first().getByLabel('Phone').fill('0788222333');
  await owner.getByLabel('Address').fill('KG 9 Ave, Nyarutarama, Kigali');
  await owner.getByRole('button', { name: 'Save address' }).click();
  await owner.getByText('Address saved').waitFor();
  await look(owner, 'settings');
  const shop = await person('shop');
  await signIn(shop, 'shop');
  await look(shop, 'shop-today');
  await shop.goto(`${base}/retailer/orders`);
  const job = () => shop.locator('.job', { hasText: 'Gooseneck kettle' });
  await job().waitFor();
  assert.match(await job().innerText(), /Nyarutarama/);
  await look(shop, 'shop-orders');
  step('8 shop receives the order');
  await job().getByRole('button', { name: 'We have it' }).click();
  await shop.getByText('Order confirmed').waitFor();
  await shop
    .locator('.tabs')
    .getByRole('button', { name: /To send/ })
    .click();
  await job().getByRole('button', { name: 'Mark as sent' }).click();
  await shop
    .getByRole('dialog')
    .getByLabel(/Delivery note/)
    .fill('Rider: Eric, 0788 000 222');
  await shop.getByRole('dialog').getByRole('button', { name: 'Mark as sent' }).click();
  await shop.getByText('Marked as sent').waitFor();
  await owner.goto(`${base}/me`);
  await owner.getByRole('link', { name: 'Diane & Yves' }).click();
  await look(owner, 'owner-gifts');
  await owner.locator('.tabs').getByRole('button', { name: 'More' }).click();
  await look(owner, 'owner-more');
  await owner.getByRole('button', { name: /^Orders/ }).click();
  await owner.getByText('On its way').waitFor();
  await owner.getByText(/Rider: Eric/).waitFor();
  await look(owner, 'owner-orders');
  await owner
    .locator('.tabs')
    .getByRole('button', { name: /Thank-yous/ })
    .click();
  await owner.getByText('Auntie Rose').waitFor();
  await look(owner, 'owner-thanks');
  await shop
    .locator('.tabs')
    .getByRole('button', { name: /On the way/ })
    .click();
  await job().getByRole('button', { name: 'Mark as delivered' }).click();
  await shop.getByText('Marked as delivered').waitFor();
  await owner.locator('.tabs').getByRole('button', { name: 'Gifts', exact: true }).click();
  await owner.reload();
  await owner.getByText('Delivered').first().waitFor();
  step('9 owner sees it sent, then delivered');
  await shop.goto(`${base}/retailer/products`);
  await shop.getByRole('button', { name: 'Upload a list' }).click();
  await shop.getByRole('button', { name: 'Use an example' }).click();
  await look(shop, 'shop-import');
  await shop.getByRole('button', { name: /^Upload 2/ }).click();
  await shop.getByText('2 added, 0 updated').waitFor();
  await look(shop, 'shop-products');
  await shop.goto(`${base}/retailer/sales`);
  await look(shop, 'shop-sales');
  const admin = await person('admin');
  await signIn(admin, 'admin');
  await admin.getByText('Books balance').waitFor();
  await look(admin, 'admin');
  for (const s of [
    'orders',
    'payments',
    'refunds',
    'disputes',
    'retailers',
    'commissions',
    'registries',
    'products',
    'users',
    'activity',
  ]) {
    await admin.goto(`${base}/admin/${s}`);
    await look(admin, `admin-${s}`);
  }
  await admin.goto(`${base}/admin/refunds`);
  await admin.getByRole('button', { name: 'Send refund' }).first().click();
  await admin.getByText('Refund sent').waitFor();
  await admin.goto(`${base}/admin/disputes`);
  await admin.getByRole('button', { name: 'Open' }).first().click();
  await look(admin, 'admin-dispute');
  await admin.getByLabel('What was decided').fill('Replacement sent');
  await admin.getByRole('button', { name: 'Resolve' }).click();
  await admin.getByText('Problem resolved').waitFor();
  await admin.goto(`${base}/admin/retailers`);
  await admin.getByRole('button', { name: 'Approve' }).click();
  await admin.getByText(/is live/).waitFor();
  step('administrator refunds, resolves and approves');
  const g = await person('private guest');
  await g.goto(`${base}/r/mamas-sixtieth`);
  await look(g, 'code');
  await g.getByLabel('Access code').fill('MAMA60');
  await g.getByRole('button', { name: 'Open the registry' }).click();
  await g.getByRole('heading', { name: 'Mama’s sixtieth' }).waitFor();
  await g.goto(`${base}/nowhere`);
  await look(g, 'not-found');
  step('private code works');
  for (const p of ['/find', '/gifts', '/help', '/sell', '/privacy', '/terms', '/login']) {
    await g.goto(base + p);
    await look(g, p.slice(1));
  }
}, 4310);
