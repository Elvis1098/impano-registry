import { DatabaseSync } from 'node:sqlite';
import type { Db, Param } from '../core/env';
export function openSqlite(path: string): Db {
  const d = new DatabaseSync(path);
  d.exec(
    'PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON; PRAGMA busy_timeout=4000; PRAGMA synchronous=NORMAL;',
  );
  const cache = new Map<string, ReturnType<typeof d.prepare>>();
  const st = (s: string) => {
    let x = cache.get(s);
    if (!x) cache.set(s, (x = d.prepare(s)));
    return x;
  };
  let depth = 0;
  return {
    exec: (s) => d.exec(s),
    run: (s, ...p: Param[]) => Number(st(s).run(...p).changes),
    get: (s, ...p: Param[]) => st(s).get(...p) as any,
    all: (s, ...p: Param[]) => st(s).all(...p) as any,
    tx(fn) {
      if (depth) return fn();
      d.exec('BEGIN IMMEDIATE');
      depth++;
      try {
        const r = fn();
        d.exec('COMMIT');
        return r;
      } catch (x) {
        d.exec('ROLLBACK');
        throw x;
      } finally {
        depth--;
      }
    },
  };
}
