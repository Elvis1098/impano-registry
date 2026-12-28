// When people stop halfway, change their minds, forget or get locked out: nothing should be stuck, and nobody should be misled.
import assert from 'node:assert/strict';
import { runAll } from './harness.mjs';
await runAll(async ({ base, person, look, step, signIn, pay }) => {
  const box = (p) => p.getByRole('dialog').last(),
    reg = `${base}/r/aline-and-eric`,
    open = async (p, name) => {
      await p.getByRole('link', { name }).first().click();
      await box(p).waitFor();
    };
  const g = await person('Kamali');
  await g.goto(reg);
  await open(g, 'Agaseke peace basket');
  await g.goBack();
  await g.waitForURL(reg);
  assert.equal(await g.getByRole('dialog').count(), 0);
  await open(g, 'Agaseke peace basket');
  step('Back closes a gift and stays on the registry');
  await box(g)
    .getByRole('button', { name: /^Continue with/ })
    .click();
  await g.getByRole('button', { name: /^Pay / }).click();
  for (const t of ['Tell them who it’s from.', 'Enter the number you’ll pay from.'])
    await g.getByText(t).waitFor();
  await look(g, 'everything-missing-at-once');
  await g.getByLabel('Your name').fill('Kamali');
  await g.getByLabel(/number/).fill('0788300001');
  await g.getByRole('button', { name: /^Pay / }).click();
  await g.waitForURL(/sandbox/);
  await g.goBack();
  await g.getByRole('heading', { name: 'Carry on where you left off' }).waitFor();
  await look(g, 'unfinished-checkout');
  await g.goto(reg);
  await g
    .getByText(/You haven’t finished paying/)
    .first()
    .waitFor();
  await look(g, 'unfinished-on-registry');
  const o = await person('someone else');
  await o.goto(`${reg}`);
  await o.getByText('Someone is paying for this now').first().waitFor();
  assert.equal(await o.getByText(/You haven’t finished/).count(), 0);
  await g.getByRole('button', { name: 'Cancel, or start again' }).first().click();
  await g
    .getByText(/You haven’t finished paying/)
    .first()
    .waitFor({ state: 'detached' });
  await o.reload();
  await o.getByRole('link', { name: 'Agaseke peace basket' }).waitFor();
  assert.equal(await o.getByText('Someone is paying for this now').count(), 0);
  await open(g, 'Agaseke peace basket');
  await box(g)
    .getByRole('button', { name: /^Continue with/ })
    .click();
  await pay(g);
  await g.getByText('Murakoze! Thank you').waitFor();
  step('a payment left halfway can be found, cancelled and started again');

  const c = await person('Mutesi');
  await c.goto(reg);
  await open(c, 'Cast-iron casserole, 26 cm');
  await box(c).getByRole('button', { name: 'I’ll get this one' }).click();
  await box(c).getByLabel('Your name').fill('Mutesi');
  await box(c).getByLabel('Your phone number').fill('0788300002');
  await look(c, 'reserve-with-number');
  await box(c).getByRole('button', { name: 'Reserve this gift' }).click();
  await c.waitForURL(/reserved/);
  await c.goto(`${base}/given`);
  await c.getByRole('heading', { name: 'Gifts you’re getting yourself' }).waitFor();
  await look(c, 'given-with-reservation');
  await c.goto(reg);
  await c.getByText(/You said you’d get/).waitFor();
  const a = await person('Aline');
  await signIn(a, 'aline');
  await a.locator('.my-reg', { hasText: 'Aline & Eric' }).getByRole('link', { name: 'Manage' }).click();
  await a.getByText('Reserved by Mutesi').waitFor();
  await look(a, 'owner-sees-reservation');
  await a.getByRole('button', { name: 'Make it available again' }).click();
  await box(a).getByRole('button', { name: 'Make it available' }).click();
  await a.getByText('Reserved by Mutesi').waitFor({ state: 'detached' });
  await o.reload();
  await o.getByRole('link', { name: 'Cast-iron casserole, 26 cm' }).first().waitFor();
  await c.reload();
  await c.getByText(/You said you’d get/).waitFor({ state: 'detached' });
  step('a forgotten reservation can be found again by the guest, and undone by the owner');

  const row = a.locator('.own-row', { hasText: 'Carved igisoro board' });
  await row.getByText(/If it isn’t covered by/).waitFor();
  await row.getByRole('button', { name: 'Stop collecting' }).click();
  await row.getByText(/is still missing/).waitFor();
  await row.getByRole('button', { name: 'Pay the seller' }).click();
  await box(a)
    .getByLabel(/phone number, MoMo Pay code/)
    .fill('0788 111 222');
  await box(a).getByRole('button', { name: 'Ask for this payment' }).click();
  await box(a).getByText('Tick this to go ahead, or keep collecting.').waitFor();
  await look(a, 'short-of-the-price');
  await box(a)
    .getByLabel(/myself/)
    .check();
  await box(a).getByLabel('Who should be paid?').fill('Jean Bosco');
  await box(a).getByRole('button', { name: 'Ask for this payment' }).click();
  await row.getByText('15,000 RWF to Jean Bosco').waitFor();
  const ad = await person('admin');
  await signIn(ad, 'admin');
  await ad.goto(`${base}/admin/goal-payments`);
  await ad.locator('tr', { hasText: 'Jean Bosco' }).getByRole('button', { name: 'Open' }).click();
  await box(ad).getByText('This isn’t the seller guests saw').waitFor();
  await look(ad, 'admin-seller-differs');
  step(
    'a part-paid gift is only bought once the owner covers the rest, and a different seller is pointed out',
  );

  const l = await person('locked out');
  await l.goto(`${base}/login`);
  await l.getByRole('link', { name: 'Can’t sign in?' }).click();
  await l.getByLabel('Phone number or email').fill('keza@impano.example');
  await l.getByRole('button', { name: 'Ask for a link' }).click();
  await l.getByRole('heading', { name: 'We’re on it' }).waitFor();
  await look(l, 'asked-for-a-link');
  await ad.goto(`${base}/admin/recoveries`);
  await ad.locator('tr', { hasText: 'Keza' }).getByRole('button', { name: 'Open' }).click();
  await box(ad).getByRole('button', { name: 'Make a link' }).click();
  const url = await box(ad).locator('code').textContent();
  await look(ad, 'admin-recovery');
  await l.goto(url);
  await l.getByLabel('New password').fill('a-brand-new-one');
  await look(l, 'new-password');
  await l.getByRole('button', { name: 'Save and sign in' }).click();
  await l.getByRole('heading', { name: /Hello, Keza/ }).waitFor();
  step('someone locked out gets back in');

  const n = await person('new owner');
  await n.goto(`${base}/create?for=birthday`);
  await n.getByLabel('Title').fill('Sam turns 40');
  await n.getByLabel('Who are the gifts for?').fill('Sam');
  await n.getByLabel('Date').fill('2020-01-01');
  await n.getByText(/already passed/).waitFor();
  await n.getByLabel('Date').fill('');
  await n.getByRole('button', { name: 'Continue' }).click();
  await look(n, 'step-two');
  await n.getByRole('button', { name: 'Add your own gift' }).click();
  await box(n).getByLabel('What is it?').fill('Plates');
  await box(n)
    .getByLabel(/About how much/)
    .fill('4000');
  await box(n).getByRole('textbox', { name: /Link/ }).fill('instagram');
  await box(n).getByRole('button', { name: 'Add to my list' }).click();
  await box(n)
    .getByText(/doesn’t look like a link/)
    .waitFor();
  await box(n).getByRole('textbox', { name: /Link/ }).fill('instagram.com/plates');
  await box(n).getByRole('button', { name: 'Need more than one' }).click();
  for (let k = 0; k < 5; k++)
    await box(n)
      .getByRole('button', { name: /more|increase|add one/i })
      .last()
      .click();
  await box(n).getByRole('button', { name: 'Add to my list' }).click();
  await n.getByRole('button', { name: 'Continue' }).click();
  await n.getByLabel('Your name', { exact: true }).fill('Sam');
  await n.getByLabel('Phone number or email').fill('0788 444 555');
  await n.getByLabel('Password').fill('a-long-password');
  await n.getByRole('button', { name: 'Publish my registry' }).click();
  await n.getByRole('heading', { name: 'It’s ready. Send it out!' }).waitFor();
  await look(n, 'published');
  const link = decodeURIComponent(
    await n
      .getByRole('link', { name: /WhatsApp/ })
      .first()
      .getAttribute('href'),
  ).match(/https?:\/\/localhost[^\s]+\/r\/[\w-]+/)[0];
  await o.goto(link);
  await open(o, 'Plates');
  await box(o).getByRole('button', { name: 'I’ll get some of these' }).click();
  await box(o)
    .getByRole('button', { name: /more|increase|add one/i })
    .click();
  await box(o).getByText('The other 4 stay on the list for someone else.').waitFor();
  await look(o, 'some-of-six');
  await box(o).getByLabel('Your name').fill('Rita');
  await box(o).getByLabel('Your phone number').fill('0788300003');
  await box(o).getByRole('button', { name: 'Reserve these' }).click();
  await o.waitForURL(/reserved/);
  await o.goto(link);
  await o.getByText('4 of them').waitFor();
  step('one guest gets two of six plates, and four stay on the list');
}, 4350);
