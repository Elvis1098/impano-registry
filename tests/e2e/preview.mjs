// The in-browser preview: one person plays every part. Served statically under a policy like the one artifacts use.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const { chromium } = createRequire('/')('playwright'),
  T = {
    '.html': 'text/html',
    '.js': 'text/javascript',
    '.css': 'text/css',
    '.jpg': 'image/jpeg',
    '.svg': 'image/svg+xml',
    '.woff2': 'font/woff2',
  };
const srv = http
  .createServer((q, r) => {
    const f = path.join('dist-preview', q.url === '/' ? 'index.html' : q.url.split('?')[0]);
    if (!fs.existsSync(f)) return r.writeHead(404).end();
    r.writeHead(200, {
      'content-type': T[path.extname(f)] ?? 'application/octet-stream',
      'content-security-policy':
        "default-src 'self'; script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; connect-src 'none'",
    });
    fs.createReadStream(f).pipe(r);
  })
  .listen(4320);
const b = await chromium.launch(),
  problems = [];
let code = 0;
try {
  const p = await (
    await b.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true })
  ).newPage();
  p.setDefaultTimeout(6000);
  p.on('pageerror', (e) => problems.push(e.message));
  p.on('console', (m) => m.type() === 'error' && problems.push(m.text()));
  p.on('response', (r) => r.status() >= 400 && problems.push(`${r.status()} ${r.url()}`));
  const t = Date.now();
  await p.goto('http://localhost:4320/#r-aline-and-eric');
  await p.getByRole('heading', { name: 'Aline & Eric', level: 1 }).waitFor();
  console.log(`opens a shared link in ${Date.now() - t} ms`);
  await p.getByRole('link', { name: /Agaseke/ }).click();
  await p.getByRole('dialog').waitFor();
  await p.goBack();
  await p.getByRole('dialog').waitFor({ state: 'detached' });
  await p.getByRole('heading', { name: 'Aline & Eric', level: 1 }).waitFor();
  await p.getByRole('link', { name: /Agaseke/ }).click();
  await p.getByRole('dialog').getByRole('button', { name: 'Close' }).click();
  await p.getByRole('dialog').waitFor({ state: 'detached' });
  assert.match(p.url(), /#r-aline-and-eric$/);
  console.log('Back closes a gift');
  await p.getByRole('link', { name: /Double-door fridge/ }).click();
  await p
    .getByRole('dialog')
    .getByRole('radio', { name: /^Everything that’s left/ })
    .check();
  await p.getByRole('dialog').getByRole('button', { name: 'Continue with 200,000 RWF' }).click();
  await p.getByLabel('Your name').fill('Preview Guest');
  await p.getByLabel(/number/).fill('0788123456');
  await p.getByRole('button', { name: /^Pay / }).click();
  await p.getByRole('button', { name: 'Approve payment' }).click();
  await p.getByText('Murakoze! Thank you').waitFor();
  console.log('finishes a group gift');
  if (process.env.SHOTS) await p.screenshot({ path: `${process.env.SHOTS}/preview-receipt.png` });
  await p.waitForTimeout(800);
  await p.reload();
  await p.getByText('Murakoze! Thank you').waitFor();
  console.log('survives a reload');
  await p.goto('http://localhost:4320/#r-alines-fellowship');
  await p.getByRole('link', { name: 'My flight to Accra' }).click();
  await p.getByRole('heading', { name: 'My flight to Accra', level: 1 }).waitFor();
  assert.match(p.url(), /#goal-gl_\w+-alines-fellowship/);
  await p.reload();
  await p.getByText('65% there').waitFor();
  await p.goto('http://localhost:4320/#given');
  await p.getByText('Double-door fridge').waitFor();
  console.log('goal links and given gifts work');
  const role = async (name) => {
    await p.getByRole('button', { name: 'Menu' }).click();
    await p.getByRole('link', { name: 'Sign in' }).click();
    await p.getByRole('button', { name }).click();
  };
  await role('Shop');
  await p
    .locator('.job', { hasText: 'Double-door fridge' })
    .getByRole('button', { name: 'We have it' })
    .click();
  await p.getByText('Order confirmed').waitFor();
  await p.getByRole('button', { name: 'Sign out' }).click();
  console.log('shop confirms it');
  await role('Registry owner');
  await p.getByRole('link', { name: 'Aline & Eric' }).click();
  await p.locator('.tabs').getByRole('button', { name: 'More' }).click();
  await p.getByRole('button', { name: /^Orders/ }).click();
  await p.locator('.own-row', { hasText: 'Double-door fridge' }).getByText('Shop is preparing it').waitFor();
  await p.getByRole('button', { name: 'Menu' }).click();
  await p.getByRole('button', { name: 'Sign out' }).click();
  console.log('owner sees it');
  await role('Administrator');
  await p.getByText('Books balance').waitFor();
  console.log('administrator’s books balance');
  await p.getByRole('button', { name: 'Reset demo' }).click();
  await p.getByRole('heading', { name: /The gifts/ }).waitFor();
  console.log('resets');
  assert.deepEqual(problems, []);
} catch (e) {
  code = 1;
  console.error(e, problems);
} finally {
  await b.close();
  srv.close();
  process.exit(code);
}
