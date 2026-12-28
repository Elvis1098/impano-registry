// Cover photos, personal goals, flexible and specific money, moving it with consent, and paying for a goal.
import assert from 'node:assert/strict';
import { runAll } from './harness.mjs';
await runAll(async ({ base, person, look, step, signIn, pay }) => {
  const tab = (p, name) => p.locator('.tabs').getByRole('button', { name }).click(),
    box = (p) => p.getByRole('dialog').last();
  const owner = await person('owner');
  await owner.goto(`${base}/create?for=milestone`);
  if (await owner.getByRole('button', { name: 'Personal milestone' }).count())
    await owner.getByRole('button', { name: 'Personal milestone' }).click();
  await owner.getByLabel('Title').fill('Keza goes to Nairobi');
  await owner.getByLabel('Who are the gifts for?').fill('Keza');
  await owner.getByLabel(/A few words/).fill('I start in September.');
  await owner.getByRole('button', { name: 'Add a photo' }).click();
  await box(owner).locator('input[type=file]').first().setInputFiles('public/img/s/moving.jpg');
  const frame = box(owner).locator('.frame');
  await box(owner).locator('.frame.can-move').waitFor();
  await box(owner).getByRole('slider').fill('1.8');
  await frame.focus();
  await owner.keyboard.press('ArrowRight');
  await look(owner, 'cover-editor');
  await box(owner)
    .getByRole('button', { name: /Use|Save/ })
    .last()
    .click();
  await owner.getByRole('button', { name: 'Change or move photo' }).waitFor();
  await look(owner, 'cover-chosen');
  step('cover photo uploaded and moved');
  await owner.getByRole('button', { name: 'Continue' }).click();
  await owner.getByRole('button', { name: /^Education/ }).waitFor();
  await look(owner, 'goal-kinds');
  await owner.getByRole('button', { name: /^Education/ }).click();
  await box(owner).getByRole('button', { name: 'Add this goal' }).click();
  await box(owner).getByText('Say what you’re raising money for.').waitFor();
  await box(owner)
    .getByLabel(/What are you raising/)
    .fill('My first term');
  await box(owner).getByLabel('How much do you need?').fill('500000');
  await box(owner)
    .getByLabel(/Why does it matter/)
    .fill('I’ve been saving for this since school.');
  await look(owner, 'goal-form');
  await box(owner).getByRole('button', { name: 'Add this goal' }).click();
  await owner.getByText('My first term').first().waitFor();
  await owner
    .getByRole('group', { name: 'What to add' })
    .getByRole('button', { name: /^Gifts/ })
    .click();
  for (const g of ['14-inch laptop', 'Cabin suitcase']) {
    await owner.getByPlaceholder('Search gifts or shops').fill(g);
    await owner
      .getByRole('button', { name: new RegExp(`Add.*${g}`) })
      .first()
      .click();
  }
  await look(owner, 'gifts-and-goals');
  await owner.getByRole('button', { name: 'Continue' }).click();
  await owner.getByText('See how it will look').click();
  await owner.getByLabel('Your name', { exact: true }).fill('Keza Uwera');
  await owner.getByLabel('Phone number or email').fill('0788 444 555');
  await owner.getByLabel('Password').fill('a-long-password');
  await look(owner, 'preview-before-publishing');
  await owner.getByRole('button', { name: 'Publish my registry' }).click();
  await owner.waitForURL(/tab=share/);
  const link = decodeURIComponent(
      await owner
        .getByRole('link', { name: /WhatsApp/ })
        .first()
        .getAttribute('href'),
    ).match(/https?:\/\/localhost[^\s]+\/r\/[\w-]+/)[0],
    id = owner.url().match(/\/r\/([\w-]+)/)[1];
  step('registry with a goal and two gifts published');
  const give = async (name, what, amount, pref, phone) => {
    const p = await person(name);
    await p.goto(link);
    if (what === 'goal') {
      await p.getByRole('link', { name: 'My first term' }).click();
      await p.getByRole('link', { name: 'Help make it happen' }).click();
    } else {
      await p
        .getByRole('link', { name: new RegExp(what) })
        .first()
        .click();
      const g = p.getByRole('dialog');
      await g.getByRole('radio', { name: /^Part of it/ }).check();
      await g.getByLabel('Or type any amount').fill(String(amount));
      await g.getByRole('button', { name: /^Continue with/ }).click();
    }
    await p.waitForURL(/give/);
    if (what === 'goal') await p.getByLabel('Or type any amount').fill(String(amount));
    await p.getByLabel('Your name').fill(name);
    await p.getByLabel(/number/).fill(phone);
    await pay(p, undefined, pref === only ? undefined : pref);
    await p.getByText('Murakoze! Thank you').waitFor();
    return p;
  };
  const flex = /choose something else here/,
    only = /^Ask me first/,
    a = await give('Uncle Jean', '14-inch laptop', 200000, flex, '0788100001');
  await look(a, 'receipt-flexible');
  const b = await give('Grace', '14-inch laptop', 100000, only, '0788100002'),
    c = await give('Moses', 'goal', 60000, only, '0788100003');
  await look(c, 'receipt-goal');
  await c.goto(link);
  await c.getByText('12% there').first().waitFor();
  await look(c, 'registry-with-goal');
  await c.getByRole('link', { name: 'My first term' }).click();
  await look(c, 'goal-page');
  step('money given to a gift and to a goal, flexible and specific');
  await owner.goto(`${base}/me/r/${id}?tab=money`);
  await owner.getByText('Every contribution').waitFor();
  await look(owner, 'money');
  await owner.getByRole('button', { name: /Move money from .*laptop/i }).click();
  await box(owner)
    .getByRole('radio', { name: /My first term/ })
    .check();
  await box(owner)
    .getByText(/Also ask the person/)
    .click();
  await box(owner)
    .getByLabel(/Why the change/)
    .fill('My school is lending me a laptop.');
  await look(owner, 'move');
  await box(owner).getByRole('button', { name: 'See what would happen' }).click();
  await box(owner).getByText('Check before you confirm').waitFor();
  await look(owner, 'move-preview');
  await box(owner)
    .getByRole('button', { name: /^Move 200,000/ })
    .click();
  await owner
    .getByText(/200,000 RWF moved/)
    .first()
    .waitFor();
  await owner.getByText('Waiting for answers').waitFor();
  await look(owner, 'money-after');
  step('flexible money moved, specific money asked about');
  await a.reload();
  await a.getByText(/Plans changed/).waitFor();
  await a.getByText('Everything that’s happened to your money').click();
  await look(a, 'receipt-moved');
  await b.goto(link);
  await b.getByText('Keza would like to ask you about your gift').waitFor();
  await b.getByRole('link', { name: 'See the question' }).click();
  await b.getByText('My school is lending me a laptop.').first().waitFor();
  await look(b, 'question');
  await b.getByRole('button', { name: 'Yes, move it' }).click();
  await b.getByText(/Plans changed/).waitFor();
  await look(b, 'answered');
  await b.goto(`${base}/given`);
  await b.getByText(/Now with My first term/).waitFor();
  await look(b, 'given');
  step('one giver told, the other asked and agreed');
  await c.goto(link);
  await c.getByText('72% there').first().waitFor();
  const d = await give('The cousins', 'goal', 140000, flex, '0788100004');
  await d.goto(link);
  await d.getByText('Reached', { exact: true }).first().waitFor();
  await owner.goto(`${base}/me/r/${id}?tab=goals`);
  await look(owner, 'goals-tab');
  await owner.getByRole('button', { name: 'Post news' }).click();
  await box(owner)
    .getByLabel(/What’s happened/)
    .fill('I’ve got my student number.');
  await box(owner).getByRole('button', { name: 'Post' }).click();
  await owner.getByText('Posted').waitFor();
  await owner.getByRole('button', { name: 'Use the money' }).click();
  await box(owner).getByLabel('Who should be paid?').fill('Nairobi College');
  await box(owner).getByLabel('What for?').fill('Tuition, first term');
  await box(owner)
    .getByLabel(/Invoice/)
    .fill('INV-2041');
  await look(owner, 'use-money');
  await box(owner).getByRole('button', { name: 'Ask for this payment' }).click();
  await owner.getByText('Being checked').waitFor();
  step('goal reached, payment requested');
  const admin = await person('admin');
  await signIn(admin, 'admin');
  await admin.getByText('Books balance').waitFor();
  await look(admin, 'admin');
  for (const s of ['goals', 'moves', 'messages']) {
    await admin.goto(`${base}/admin/${s}`);
    await look(admin, `admin-${s}`);
  }
  await admin.goto(`${base}/admin/goal-payments`);
  const row = () => admin.locator('tr', { hasText: 'Nairobi College' }).getByRole('button', { name: 'Open' });
  await row().click();
  await look(admin, 'admin-goal-payment');
  await box(admin).getByRole('button', { name: 'Approve' }).click();
  await admin.getByText('Approved').first().waitFor();
  await row().click();
  await box(admin).getByLabel('Transfer reference').fill('BK-7781');
  await box(admin).getByRole('button', { name: 'Record payment' }).click();
  await admin.getByText('Payment recorded').waitFor();
  await admin.goto(`${base}/admin/payments`);
  await admin.locator('tr', { hasText: 'Grace' }).getByRole('button', { name: 'Follow' }).click();
  await admin.getByText('Everything that’s happened').waitFor();
  await look(admin, 'admin-trace');
  await admin.goto(`${base}/admin`);
  await admin.getByText('Books balance').waitFor();
  step('administrator checked and paid it, and the books balance');
  await c.goto(`${base}/given`);
  await c.locator('.given-row').first().click();
  await c.getByText(/Nairobi College, tuition/).waitFor();
  await look(c, 'receipt-used');
  await owner.goto(`${base}/me/r/${id}?tab=settings`);
  await owner.getByRole('button', { name: 'Change or move photo' }).click();
  await look(owner, 'change-cover');
  await box(owner)
    .getByRole('button', { name: /Remove|usual/ })
    .first()
    .click();
  await box(owner)
    .getByRole('button', { name: /Use|Save/ })
    .last()
    .click();
  await owner.getByText('Cover updated').waitFor();
  await owner.goto(`${base}/me`);
  await owner.getByRole('button', { name: 'Your profile and photo' }).click();
  await box(owner).getByRole('button', { name: 'Add a photo' }).click();
  await box(owner).locator('input[type=file]').first().setInputFiles('public/img/s/hero.jpg');
  await box(owner).locator('.frame.can-move').waitFor();
  await look(owner, 'profile-photo');
  await box(owner)
    .getByRole('button', { name: /Use|Save/ })
    .last()
    .click();
  await owner.getByRole('button', { name: 'Change photo' }).waitFor();
  await box(owner).getByRole('button', { name: 'Save' }).click();
  await owner.getByText('Profile saved').waitFor();
  await look(owner, 'my-registries');
  await d.goto(link);
  const cover = await d
    .locator('.mast .cover img, .mast .cover .pic')
    .first()
    .evaluate((e) => e.currentSrc || e.style.backgroundImage || e.querySelector?.('img')?.src || '');
  assert.match(cover, /graduation/);
  await look(d, 'cover-and-profile');
  step('cover removed, profile photo added, and neither touched the other');
}, 4330);
