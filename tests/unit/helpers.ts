import { type SessionTransport } from '../../server/core/http';
import { createApi } from '../../server/app';
import { migrate } from '../../server/core/schema';
import { openSqlite } from '../../server/node/sqlite';
import { seedDemo } from '../../server/seed';
import { SandboxProvider } from '../../server/services/payment-provider';
import type { Env } from '../../server/core/env';
let worlds = 0;
export async function world() {
  const id = worlds++;
  let now = Date.UTC(2026, 11, 22, 9);
  const db = openSqlite(':memory:');
  migrate(db);
  const pay = new SandboxProvider('test-secret');
  const env: Env = {
    db,
    demo: true,
    secureCookies: false,
    clock: { now: () => now },
    fetchLink: null,
    payments: pay,
    storage: {
      async saveImage() {
        return '/uploads/x.png';
      },
    },
  };
  await seedDemo(env);
  const jar: Record<string, string | undefined> = {};
  let who = 'guest',
    n = 0;
  const t: SessionTransport = {
    read: () => jar[who],
    write: (_c, tok) => {
      jar[who] = tok;
    },
    clear: () => {
      delete jar[who];
    },
  };
  const app = createApi(env, t, () => `client-${id}-${n++}`);
  /** Calls the API as a named person; each keeps their own session. */
  const as =
    (person: string) =>
    async (method: string, path: string, body?: unknown, headers: Record<string, string> = {}) => {
      who = person;
      const r = await app.fetch(
        new Request(`http://impano.test/api${path}`, {
          method,
          headers: { ...(body !== undefined ? { 'content-type': 'application/json' } : {}), ...headers },
          body: body === undefined ? undefined : JSON.stringify(body),
        }),
      );
      return { status: r.status, body: (await r.json()) as any };
    };
  const guest = as('guest'),
    login = async (p: string) => {
      const c = as(p);
      const r = await c('POST', '/auth/login', { login: `${p}@impano.example`, password: 'impano-demo' });
      if (r.status !== 200) throw new Error(JSON.stringify(r));
      return c;
    };
  const slug = 'aline-and-eric',
    reg = async () => (await guest('GET', `/r/${slug}`)).body,
    item = async (name: string) => (await reg()).items.find((i: any) => i.name.startsWith(name));
  const give = async (name: string, o: Record<string, unknown> = {}) =>
    guest('POST', `/r/${slug}/items/${(await item(name)).id}/gift`, {
      name: 'Test Guest',
      preference: 'specific',
      method: 'momo',
      phone: '0788123456',
      ...o,
    });
  const goalOf = async (s: string, title: string) =>
    (await guest('GET', `/r/${s}`)).body.goals.find((g: any) => g.title.startsWith(title));
  const giveGoal = async (s: string, title: string, amount: number, o: Record<string, unknown> = {}) =>
    guest('POST', `/r/${s}/goals/${(await goalOf(s, title)).id}/give`, {
      name: 'Test Guest',
      preference: 'specific',
      method: 'momo',
      phone: '0788123456',
      amount,
      ...o,
    });
  const settle = (next: string, outcome = 'approve') => guest('POST', next, { outcome });
  return {
    env,
    pay,
    as,
    guest,
    login,
    reg,
    item,
    give,
    goalOf,
    giveGoal,
    settle,
    slug,
    tick: (ms: number) => {
      now += ms;
    },
    app,
  };
}
export const MIN = 60_000;
