import fs from 'node:fs';
import path from 'node:path';
import { nodeEnv } from './env';
if (process.env.NODE_ENV === 'production') throw new Error('Refusing to reset a production database.');
const dir = path.resolve(process.env.DATA_DIR ?? 'data');
for (const f of ['impano.db', 'impano.db-wal', 'impano.db-shm'])
  fs.rmSync(path.join(dir, f), { force: true });
await nodeEnv({ demo: true });
console.log(`Demo data created in ${dir}`);
