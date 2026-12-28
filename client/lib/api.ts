import { useCallback, useEffect, useRef, useState } from 'react';
export class ApiError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
    public fields: Record<string, string> = {},
    public rows?: { row: number; message: string }[],
  ) {
    super(message);
  }
}
/** Hosts can swap these: the preview answers API calls inside the page and has no server paths of its own. */
export const host = {
  request: (path: string, init: RequestInit): Promise<Response> => fetch(path, init),
  asset: (src: string) => src,
  shareUrl: (path: string) => location.origin + path,
  preview: false,
  reset: null as null | (() => Promise<void>),
};
const codes = new Map<string, string>();
export const registryCode = {
  get: (s: string) => {
    if (!codes.has(s))
      try {
        const v = sessionStorage.getItem(`code:${s}`);
        if (v) codes.set(s, v);
      } catch {
        /* storage may be blocked */
      }
    return codes.get(s) ?? '';
  },
  set: (s: string, v: string) => {
    codes.set(s, v);
    try {
      sessionStorage.setItem(`code:${s}`, v);
    } catch {
      /* same */
    }
  },
};
export async function api<T = any>(
  path: string,
  body?: unknown,
  method = body === undefined ? 'GET' : 'POST',
): Promise<T> {
  const headers: Record<string, string> = {},
    slug = /^\/r\/([\w-]+)/.exec(path)?.[1];
  if (body !== undefined) headers['content-type'] = 'application/json';
  if (slug && registryCode.get(slug)) headers['x-registry-code'] = registryCode.get(slug);
  let r: Response;
  try {
    r = await host.request(`/api${path}`, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
      credentials: 'same-origin',
    });
  } catch {
    throw new ApiError(0, 'offline', 'You seem to be offline. Check your connection and try again.');
  }
  const j = await r.json().catch(() => null);
  if (!r.ok)
    throw new ApiError(
      r.status,
      j?.error?.code ?? 'server',
      j?.error?.message ?? 'Something went wrong. Please try again.',
      j?.error?.fields,
      j?.error?.rows,
    );
  return j as T;
}
/** Loads on mount and when the path changes; reload() refreshes quietly without flashing the loading state. */
export function useLoad<T = any>(path: string | null) {
  const [s, set] = useState<{ data?: T; error?: ApiError; path: string | null }>({ path });
  const live = useRef(path);
  live.current = path;
  const reload = useCallback(async () => {
    if (!path) return;
    try {
      const data = await api<T>(path);
      if (live.current === path) set({ data, path });
    } catch (e) {
      if (live.current === path)
        set((o) => ({ data: o.path === path ? o.data : undefined, error: e as ApiError, path }));
    }
  }, [path]);
  useEffect(() => {
    void reload();
  }, [reload]);
  const stale = s.path !== path;
  return {
    data: stale ? undefined : s.data,
    last: s.data,
    error: stale ? undefined : s.error,
    loading: !!path && (stale || (!s.data && !s.error)),
    reload,
    set: (data: T) => set({ data, path }),
  };
}
/** Runs one async action at a time and keeps its error for the form to show. */
export function useAction() {
  const [busy, setBusy] = useState(false),
    [error, setError] = useState<ApiError | null>(null),
    lock = useRef(false);
  const run = useCallback(async <T>(fn: () => Promise<T>): Promise<T | undefined> => {
    if (lock.current) return undefined;
    lock.current = true;
    setBusy(true);
    setError(null);
    try {
      return await fn();
    } catch (e) {
      setError(
        e instanceof ApiError ? e : new ApiError(0, 'client', 'Something went wrong. Please try again.'),
      );
      return undefined;
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }, []);
  return { busy, error, run, clear: () => setError(null), field: (n: string) => error?.fields[n] };
}
