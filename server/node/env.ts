import { randomBytes } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { Env } from '../core/env';
import { migrate } from '../core/schema';
import { SandboxProvider } from '../services/payment-provider';
import { seedBase, seedDemo } from '../seed';
import { fetchImage, fetchLink } from './fetch-link';
import { openSqlite } from './sqlite';
export async function nodeEnv(
  o: { dataDir?: string; demo?: boolean } = {},
): Promise<Env & { uploads: string }> {
  const prod = process.env.NODE_ENV === 'production',
    demo = o.demo ?? (process.env.DEMO_MODE ? process.env.DEMO_MODE === '1' : !prod);
  const dir = path.resolve(o.dataDir ?? process.env.DATA_DIR ?? 'data'),
    uploads = path.join(dir, 'uploads');
  fs.mkdirSync(uploads, { recursive: true });
  const provider = process.env.PAYMENT_PROVIDER ?? 'sandbox';
  if (provider !== 'sandbox')
    throw new Error(
      `No payment provider called “${provider}” is installed. See server/services/payment-provider.ts.`,
    );
  if (prod && !demo)
    throw new Error(
      'Refusing to start: the only installed payment provider is the test sandbox. Install a licensed provider, or set DEMO_MODE=1 to run a demonstration.',
    );
  const db = openSqlite(path.join(dir, 'impano.db')),
    fresh = migrate(db);
  const env = {
    db,
    uploads,
    demo,
    secureCookies: prod,
    clock: { now: () => Date.now() },
    fetchLink: (u: string) => fetchLink(u),
    fetchImage,
    payments: new SandboxProvider(process.env.PAYMENT_SANDBOX_SECRET ?? randomBytes(24).toString('hex')),
    storage: {
      async saveImage(b: Uint8Array, mime: string) {
        const f = `${randomBytes(12).toString('hex')}.${mime.split('/')[1]!.replace('jpeg', 'jpg')}`;
        await fs.promises.writeFile(path.join(uploads, f), b);
        return `/uploads/${f}`;
      },
    },
  };
  if (fresh) await (demo ? seedDemo(env) : seedBase(env));
  return env;
}
