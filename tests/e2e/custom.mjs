// Gifts an owner describes and photographs themselves: adding them, buying them, chipping in, and paying the seller.
import assert from 'node:assert/strict';
import { runAll } from './harness.mjs';
await runAll(async ({ base, person, look, step, signIn, pay }) => {
  const box = (p) => p.getByRole('dialog').last(),
    owner = await person('owner');
  await owner.goto(`${base}/create?for=birthday`);
  await owner.getByLabel('Title').fill('Diane turns 25');
  await owner.getByLabel('Who are the gifts for?').fill('Diane');
  await owner.getByRole('button', { name: 'Continue' }).click();
  await owner.getByRole('button', { name: 'Add your own gift' }).click();
  await box(owner).getByRole('button', { name: 'Add to my list' }).click();
  await box(owner).getByText('Say what the gift is.').waitFor();
  await box(owner)
    .getByText(/Enter roughly what it costs/)
    .waitFor();
  await look(owner, 'own-gift-errors');
  await box(owner).locator('input[type=file]').setInputFiles('public/img/s/moving.jpg');
  await box(owner).getByAltText('Your photo').waitFor();
  await box(owner).getByLabel('What is it?').fill('Green hoodie');
  await box(owner)
    .getByLabel(/About how much/)
    .fill('30000');
  await box(owner)
    .getByLabel(/Where can people get it/)
    .fill('Kimironko market, stall 14');
  await box(owner)
    .getByLabel(/get right/)
    .fill('Size M');
  await look(owner, 'own-gift-form');
  await box(owner).getByRole('button', { name: 'Add to my list' }).click();
  await owner.getByRole('heading', { name: '1 gift of your own' }).waitFor();
  await owner.getByRole('button', { name: 'Add your own gift' }).click();
  await box(owner).getByLabel('What is it?').fill('A stool my uncle makes');
  await box(owner).getByLabel('I don’t know the price').check();
  assert(await box(owner).getByRole('switch').isDisabled());
  await box(owner).getByRole('button', { name: 'Add to my list' }).click();
  await owner.getByRole('button', { name: 'Edit A stool my uncle makes' }).click();
  await box(owner)
    .getByLabel(/Describe it/)
    .fill('Three legs, dark wood.');
  await box(owner).getByRole('button', { name: 'Save' }).click();
  await look(owner, 'own-gifts-in-draft');
  await owner.reload();
  await owner.getByRole('heading', { name: '2 gifts of your own' }).waitFor();
  step('two gifts described before signing in, one with a photo, and kept after a reload');
  await owner.getByRole('button', { name: 'Continue' }).click();
  await owner.getByLabel('Your name', { exact: true }).fill('Diane Ingabire');
  await owner.getByLabel('Phone number or email').fill('0788 222 333');
  await owner.getByLabel('Password').fill('a-long-password');
  await owner.getByRole('button', { name: 'Publish my registry' }).click();
  await owner.waitForURL(/tab=share/);
  const link = decodeURIComponent(
      await owner
        .getByRole('link', { name: /WhatsApp/ })
        .first()
        .getAttribute('href'),
    ).match(/https?:\/\/localhost[^\s]+\/r\/[\w-]+/)[0],
    id = owner.url().match(/\/r\/([\w-]+)/)[1];
  await owner.goto(`${base}/me/r/${id}?tab=settings`);
  await owner.getByLabel(/How should it reach you/).fill('Leave it at my office in Remera.');
  await owner
    .getByRole('heading', { name: 'If someone buys a gift themselves' })
    .locator('..')
    .getByRole('button', { name: 'Save' })
    .click();
  await owner.getByText('Saved').first().waitFor();
  step('published, with a note on how gifts reach them');

  const a = await person('Aunt Rose');
  await a.goto(link);
  await a.getByRole('link', { name: 'Green hoodie' }).click();
  await box(a)
    .getByText(/Buy it yourself from Kimironko/)
    .waitFor();
  await look(a, 'own-gift-sheet');
  await a.goBack();
  assert(!(await a.content()).includes('my office in Remera'));
  const src = await a
    .locator('.gift', { hasText: 'Green hoodie' })
    .locator('img')
    .first()
    .getAttribute('src');
  assert.match(src, /upload|\/u\//);
  await look(a, 'registry-own-gifts');
  await a.getByRole('link', { name: 'A stool my uncle makes' }).click();
  await box(a).getByText('Price not known').waitFor();
  assert.equal(await box(a).getByRole('radio').count(), 0);
  await box(a).getByRole('button', { name: 'I’ll get this one' }).click();
  await box(a).getByLabel('Your name').fill('Aunt Rose');
  await box(a).getByRole('button', { name: 'Reserve this gift' }).click();
  await box(a)
    .getByText(/We need a number/)
    .waitFor();
  await box(a).getByLabel('Your phone number').fill('0788200009');
  await box(a).getByRole('button', { name: 'Reserve this gift' }).click();
  await a.waitForURL(/reserved/);
  await a.getByText('Leave it at my office in Remera.').waitFor();
  await look(a, 'reserved-own-gift');
  await a.getByRole('button', { name: 'I’ve bought it' }).click();
  await a.getByText(/thank/i).first().waitFor();
  step('a guest reserves the stool and buys it, and sees where to take it');

  const chip = async (name, amount, phone) => {
    const p = await person(name);
    await p.goto(link);
    await p.getByRole('link', { name: 'Green hoodie' }).click();
    const g = box(p);
    await g.getByLabel('Or type any amount').or(g.getByText('Buy it yourself')).first().waitFor();
    if (await g.getByRole('radio', { name: /^Chip in/ }).count())
      await g.getByRole('radio', { name: /^Chip in/ }).check();
    if (amount) await g.getByLabel('Or type any amount').fill(String(amount));
    else await g.getByLabel(/^Cover everything/).check();
    await look(p, `chip-in-${name}`);
    await g.getByRole('button', { name: /^Continue with/ }).click();
    await p.waitForURL(/give/);
    await p.getByText(/never paid out as cash/).waitFor();
    await look(p, `checkout-own-${name}`);
    await p.getByLabel('Your name').fill(name);
    await p.getByLabel(/number/).fill(phone);
    await pay(p);
    await p.getByText('Murakoze! Thank you').waitFor();
    return p;
  };
  const b = await chip('Kevin', 12000, '0788200001');
  await look(b, 'receipt-own-part');
  await b.goto(link);
  await b.getByRole('link', { name: 'Green hoodie' }).click();
  await box(b).getByLabel('Or type any amount').waitFor();
  assert.equal(
    await box(b)
      .getByRole('radio', { name: /Buy it yourself/ })
      .count(),
    0,
  );
  const c = await chip('Alice', 0, '0788200002');
  await look(c, 'receipt-own-full');
  await c.goto(link);
  await c.locator('.given').getByText('Price covered').waitFor();
  step('two guests cover the hoodie together; nobody can also buy it');

  await owner.goto(`${base}/me/r/${id}`);
  await owner.getByText('The money is all there.').waitFor();
  await look(owner, 'own-gift-covered');
  await owner.getByRole('button', { name: 'Pay the seller' }).click();
  assert.equal(await box(owner).getByLabel('Who should be paid?').inputValue(), 'Kimironko market, stall 14');
  await box(owner)
    .getByLabel(/phone number, MoMo Pay code/)
    .fill('0788 999 111');
  await look(owner, 'pay-the-seller');
  await box(owner)
    .getByRole('button', { name: /Ask for this payment/ })
    .last()
    .click();
  await owner.getByText('30,000 RWF to Kimironko market, stall 14').waitFor();
  step('the owner says who sells it');
  const admin = await person('admin');
  await signIn(admin, 'admin');
  await admin.goto(`${base}/admin/requests`);
  await admin.getByText('Green hoodie').first().waitFor();
  await look(admin, 'admin-own-requests');
  await admin.goto(`${base}/admin/goal-payments`);
  const row = admin.locator('tr', { hasText: 'Kimironko market' });
  await row.getByRole('button', { name: 'Open' }).click();
  await look(admin, 'admin-pay-seller');
  await box(admin).getByRole('button', { name: 'Approve' }).click();
  await box(admin).waitFor({ state: 'hidden' });
  await row.getByRole('button', { name: 'Open' }).click();
  await box(admin).getByLabel('Transfer reference').fill('MOMO-7781');
  await box(admin).getByRole('button', { name: 'Record payment' }).click();
  await box(admin).waitFor({ state: 'hidden' });
  await owner.goto(`${base}/me/r/${id}`);
  await owner.getByText('Seller paid').waitFor();
  await c.goto(link);
  await c.locator('.given').getByText('Paid for').waitFor();
  step('the seller is paid, and the registry says so');
}, 4340);
