/** Keeps the demonstration between visits, in this browser only. Everything still works if storage is blocked. */
export interface Saved {
  db: Uint8Array;
  token?: string;
  at: number;
}
const open = () =>
  new Promise<IDBDatabase>((ok, no) => {
    const r = indexedDB.open('impano-preview', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('s');
    r.onsuccess = () => ok(r.result);
    r.onerror = () => no(r.error);
  });
const run = async <T>(mode: IDBTransactionMode, f: (s: IDBObjectStore) => IDBRequest<T>) => {
  const d = await open();
  try {
    return await new Promise<T>((ok, no) => {
      const t = d.transaction('s', mode),
        q = f(t.objectStore('s'));
      t.oncomplete = () => ok(q.result);
      t.onerror = () => no(t.error);
    });
  } finally {
    d.close();
  }
};
const KEY = 'demo-5',
  WEEKS = 3 * 7 * 864e5;
// The sample dates are relative to today, so an old copy is replaced with a fresh one.
export const load = async () => {
  try {
    const s = await run<Saved | undefined>('readonly', (o) => o.get(KEY));
    return s && Date.now() - s.at < WEEKS ? s : undefined;
  } catch {
    return undefined;
  }
};
export const save = async (s: Saved) => {
  try {
    await run('readwrite', (o) => o.put(s, KEY));
  } catch {
    /* memory only */
  }
};
export const clear = async () => {
  try {
    await run('readwrite', (o) => o.delete(KEY));
  } catch {
    /* nothing kept */
  }
};
