/** The same Db interface as Node's, on SQLite compiled to WebAssembly. */
import initSqlJs, { type Database } from 'sql.js';
import wasm from 'sql.js/dist/sql-wasm.wasm?url';
import type { Db, Param } from '../server/core/env';
const bytes = (dataUrl: string) =>
  Uint8Array.from(atob(dataUrl.slice(dataUrl.indexOf(',') + 1)), (c) => c.charCodeAt(0));
export async function openWasm(saved?: Uint8Array): Promise<Db & { dump(): Uint8Array }> {
  // Inlined because the preview's page may not fetch.
  const SQL = await initSqlJs({ wasmBinary: bytes(wasm).buffer as ArrayBuffer }),
    d: Database = new SQL.Database(saved);
  d.exec('PRAGMA foreign_keys=ON');
  let depth = 0;
  const v = (p: Param[]) => p.map((x) => x ?? null);
  const all = (s: string, p: Param[]) => {
    const st = d.prepare(s),
      out: any[] = [];
    try {
      st.bind(v(p));
      while (st.step()) out.push(st.getAsObject());
    } finally {
      st.free();
    }
    return out;
  };
  return {
    exec: (s) => {
      d.exec(s);
    },
    run: (s, ...p) => {
      d.run(s, v(p));
      return d.getRowsModified();
    },
    get: (s, ...p) => all(s, p)[0],
    all: (s, ...p) => all(s, p),
    tx(fn) {
      if (depth) return fn();
      d.exec('BEGIN');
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
    dump() {
      const b = d.export();
      d.exec('PRAGMA foreign_keys=ON');
      return b;
    },
  };
}
