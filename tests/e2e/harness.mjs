// One server, one database and one browser per run, so journeys can go in parallel.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
const req = createRequire(import.meta.url);
let chromium;
try {
  ({ chromium } = req('playwright'));
} catch {
  ({ chromium } = createRequire('/')('playwright'));
}
const SHOTS = process.env.SHOTS,
  sizes = {
    phone: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true },
    desktop: { viewport: { width: 1360, height: 900 } },
  };
export async function run(kind, port, journey) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'impano-')),
    base = `http://localhost:${port}`,
    srv = spawn('node', ['--disable-warning=ExperimentalWarning', '--import', 'tsx', 'server/node/main.ts'], {
      env: { ...process.env, PORT: String(port), DATA_DIR: dir },
      stdio: ['ignore', 'pipe', 'inherit'],
    });
  await new Promise((ok, no) => {
    srv.stdout.on('data', (d) => /running/.test(d) && ok());
    srv.on('exit', () => no(new Error('server stopped')));
  });
  const b = await chromium.launch(),
    problems = [];
  let n = 0;
  const person = async (who) => {
    const c = await b.newContext(sizes[kind]),
      p = await c.newPage();
    p.setDefaultTimeout(9000);
    p.on('pageerror', (e) => problems.push(`${who}: ${e.message}`));
    p.on(
      'console',
      (m) => m.type() === 'error' && !/40[0-9]|422/.test(m.text()) && problems.push(`${who}: ${m.text()}`),
    );
    p.who = who;
    return p;
  };
  const look = async (p, name) => {
    await p.waitForLoadState('networkidle');
    await p.waitForTimeout(350);
    const over = await p.evaluate(() => {
      const w = document.documentElement.clientWidth;
      return document.documentElement.scrollWidth > w
        ? [...document.querySelectorAll('body *')]
            .filter((e) => e.getBoundingClientRect().right > w + 1)
            .slice(0, 3)
            .map((e) => `${e.tagName}.${e.className}`)
        : null;
    });
    if (over) problems.push(`${name} overflows: ${over}`);
    if (await p.evaluate(() => [...document.querySelectorAll('dialog[open]')].some((d) => d.scrollTop > 0)))
      problems.push(`${name}: the window has slipped out of place`);
    if (SHOTS) await p.screenshot({ path: `${SHOTS}/${kind}-${String(++n).padStart(2, '0')}-${name}.png` });
  };
  const step = (t) => console.log(`  ${kind}: ${t}`),
    signIn = async (p, who) => {
      await p.goto(`${base}/login`);
      await p.getByLabel('Phone number or email').fill(`${who}@impano.example`);
      await p.getByLabel('Password').fill('impano-demo');
      await p.locator('form').getByRole('button', { name: 'Sign in' }).click();
      await p.waitForURL((u) => u.pathname !== '/login');
    };
  const pay = async (p, outcome = 'Approve payment', pref) => {
    const safe = p.getByText('We’ll ask you first, or refund you');
    await safe
      .or(p.getByRole('heading', { name: /^Let .* choose$/ }))
      .first()
      .waitFor();
    if (pref) {
      await p.locator('.consent-is').getByRole('button', { name: 'Change' }).click();
      await p.getByRole('radio', { name: pref }).check();
    }
    await p.getByRole('button', { name: /^Pay / }).click();
    await p.waitForURL(/sandbox/);
    await look(p, 'test-payment');
    await p.getByRole('button', { name: outcome }).click();
    await p.waitForURL(/receipt/);
  };
  try {
    await journey({ base, person, look, step, signIn, pay, problems, kind });
    assert.deepEqual(problems, []);
  } catch (e) {
    for (const c of b.contexts())
      for (const p of c.pages())
        if (SHOTS)
          await p
            .screenshot({ path: `${SHOTS}/${kind}-FAIL-${p.who.replace(/ /g, '')}.png` })
            .catch(() => {});
    console.log(kind, 'problems so far', problems);
    throw e;
  } finally {
    await b.close();
    srv.kill();
    fs.rmSync(dir, { recursive: true, force: true });
  }
}
export async function runAll(journey, port) {
  const only = process.argv[2],
    r = await Promise.allSettled(
      [
        ['desktop', port],
        ['phone', port + 1],
      ]
        .filter(([k]) => !only || k === only)
        .map(([k, p]) => run(k, p, journey)),
    );
  for (const x of r) if (x.status === 'rejected') console.error(x.reason);
  process.exit(r.some((x) => x.status === 'rejected') ? 1 : 0);
}
