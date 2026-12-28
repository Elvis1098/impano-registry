// Giving without choosing a gift, sharing one gift, and who a registry says is behind it.
import assert from 'node:assert/strict';
import { runAll } from './harness.mjs';
await runAll(async ({ base, person, look, step, signIn, pay }) => {
  const box = (p) => p.getByRole('dialog').last(),
    reg = `${base}/r/aline-and-eric`;
  const g = await person('Uncle Théo');
  await g.goto(reg);
  await g.getByText('Organised by Aline Uwimana').waitFor();
  await g.getByRole('link', { name: 'Give any amount' }).click();
  await g.getByRole('heading', { name: 'Let Aline & Eric choose' }).waitFor();
  assert.equal(
    await g.locator('.consent').count(),
    0,
    'there is no consent to ask for: letting them choose is the gift',
  );
  await g.getByRole('button', { name: /^Pay/ }).click();
  await g.getByText('Choose or type an amount.').waitFor();
  await look(g, 'any-amount');
  await g.getByRole('button', { name: /^20,000/ }).click();
  await g.getByLabel('Your name').fill('Uncle Théo');
  await g.getByLabel(/number/).fill('0788400001');
  await pay(g);
  await g.getByText(/to put towards anything on their list/).waitFor();
  await g.getByText(/Anything unused comes back to you/).waitFor();
  await look(g, 'any-receipt');
  step('money given without choosing a gift, with a receipt that says what happens to it');
  const o = await person('Aline');
  await signIn(o, 'aline');
  await o.locator('.my-reg', { hasText: 'Aline & Eric' }).getByRole('link', { name: 'Manage' }).click();
  await o.getByRole('heading', { name: /is waiting for you/ }).waitFor();
  await look(o, 'do-this-next');
  await o.getByRole('button', { name: 'Choose', exact: true }).click();
  await o.getByRole('button', { name: 'Choose what it’s for' }).click();
  await box(o)
    .getByRole('radio', { name: /Double-door fridge/ })
    .check();
  await box(o).getByLabel('How much?').fill('20000');
  await box(o).getByRole('button', { name: 'See what would happen' }).click();
  await box(o)
    .getByRole('button', { name: /^Move 20,000/ })
    .click();
  await o
    .getByText(/20,000 RWF moved/)
    .first()
    .waitFor();
  await g.reload();
  await g.locator('.where').getByText('Double-door fridge, 260 L').waitFor();
  await look(g, 'any-placed');
  step('the owner puts it towards the fridge, and the giver sees that');
  await g.goto(`${reg}`);
  await g.getByRole('link', { name: 'Double-door fridge, 260 L' }).click();
  const wa = decodeURIComponent(
      await box(g).getByRole('link', { name: 'Ask friends to join in' }).getAttribute('href'),
    ),
    one = /https?:\/\/\S+\/g\/it_\w+/.exec(wa)[0];
  await box(g)
    .getByRole('button', { name: /See a bigger photo/ })
    .click();
  await look(g, 'bigger-photo');
  await box(g).getByRole('button', { name: 'Close' }).click();
  const f = await person('a friend'),
    html = await (await f.request.get(one)).text();
  assert.match(html, /og:title" content="Double-door fridge, 260 L: a gift for Aline &amp; Eric"/);
  assert.match(html, /og:image" content="[^"]+fridge/);
  await f.goto(one);
  await box(f).getByRole('heading', { name: 'Double-door fridge, 260 L' }).waitFor();
  step('a friend sent one gift lands on that gift, and WhatsApp shows its photo');
  const p = await person('private guest');
  await p.goto(`${base}/r/mamas-sixtieth`);
  await p.getByLabel('Access code').fill('MAMA60');
  await p.getByRole('button', { name: 'Open the registry' }).click();
  await p.locator('.gift a').first().click();
  assert.match(
    decodeURIComponent(
      await box(p).getByRole('link', { name: 'Ask friends to join in' }).getAttribute('href'),
    ),
    /The code is MAMA60/,
  );
  assert.ok(
    !(await (await f.request.get(p.url())).text()).includes('a gift for'),
    'a private registry gives nothing away to a link preview',
  );
  await p.goto(`${base}/r/aline-and-eric/give/it_nothing`);
  await p.getByRole('heading', { name: 'We can’t find that gift' }).waitFor();
  step('a private list passes its code on, and a wrong link says so');
  await o.locator('.tabs').getByRole('button', { name: 'More' }).click();
  await o.getByRole('button', { name: /^Settings/ }).click();
  await o.getByText('Let guests give any amount and leave the choice to you').click();
  await o.getByText('Saved').first().waitFor();
  await o.waitForTimeout(500);
  await o.getByText('Show my name as the organiser').click();
  await o.waitForTimeout(700);
  await f.goto(reg);
  await f.getByRole('heading', { level: 1 }).waitFor();
  assert.deepEqual(
    [
      await f.getByRole('link', { name: 'Give any amount' }).count(),
      await f.getByText('Organised by').count(),
    ],
    [0, 0],
  );
  step('the owner can switch both off');
}, 4360);
