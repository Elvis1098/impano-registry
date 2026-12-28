/**
 * Runs the whole product inside one page: the same screens talking to the same API code, with SQLite in WebAssembly
 * in place of the server. Nothing leaves the browser, so a registry made here exists only here.
 */
import { createRoot } from 'react-dom/client';
import { type ReactNode, useEffect, useMemo, useState } from 'react';
import { NavigationType, Router, type To, createPath, parsePath } from 'react-router';
import '../client/styles/index';
import App from '../client/App';
import { host } from '../client/lib/api';
import { SessionProvider } from '../client/lib/session';
import { Toasts } from '../client/ui/index';
import { createApi } from '../server/app';
import type { Env } from '../server/core/env';
import { migrate } from '../server/core/schema';
import { seedDemo } from '../server/seed';
import { SandboxProvider } from '../server/services/payment-provider';
import { openWasm } from './db';
import { clear, load, save } from './store';
const HOME = import.meta.env.VITE_PREVIEW_URL ?? '';
// An artifact's address only carries a plain #name, so routes worth sharing are spelled with hyphens.
const toHash = (p: string) => {
  const g = /^\/r\/([\w-]+)\/goal\/(gl_\w+)$/.exec(p.split('?')[0]!);
  if (g) return `goal-${g[2]}-${g[1]}`;
  const i = /^\/r\/([\w-]+)\/g\/(it_\w+)$/.exec(p.split('?')[0]!);
  if (i) return `gift-${i[2]}-${i[1]}`;
  const m = /^\/(r|receipt|reserved)\/([\w-]+)$/.exec(p.split('?')[0]!);
  return m
    ? `${m[1]}-${m[2]}`
    : p === '/'
      ? ''
      : /^\/(find|gifts|given|help|sell|login|create)$/.test(p)
        ? p.slice(1)
        : null;
};
const fromHash = (h: string) => {
  const x = h.replace(/^#/, ''),
    g = /^goal-(gl_[a-z0-9]+)-([\w-]+)$/i.exec(x);
  if (g) return `/r/${g[2]}/goal/${g[1]}`;
  const i = /^gift-(it_[a-z0-9]+)-([\w-]+)$/i.exec(x);
  if (i) return `/r/${i[2]}/g/${i[1]}`;
  const m = /^(r|receipt|reserved)-([\w-]+)$/.exec(x);
  return m ? `/${m[1]}/${m[2]}` : /^(find|gifts|given|help|sell|login|create)$/.test(x) ? `/${x}` : '/';
};
async function start(hot: { path?: string }) {
  let kept = await load(),
    token = kept?.token,
    db = await openWasm(kept?.db).catch(() => openWasm());
  const secret = crypto.randomUUID(),
    make = async () => {
      const env: Env = {
        db,
        demo: true,
        secureCookies: false,
        clock: { now: () => Date.now() },
        fetchLink: null,
        inlineImages: true,
        payments: new SandboxProvider(secret),
        storage: {
          saveImage: async (b, mime) => {
            let s = '';
            for (let i = 0; i < b.length; i += 8192) s += String.fromCharCode(...b.subarray(i, i + 8192));
            return `data:${mime};base64,${btoa(s)}`;
          },
        },
      };
      if (migrate(db)) await seedDemo(env);
      return createApi(
        env,
        {
          read: () => token,
          write: (_c, t) => {
            token = t;
          },
          clear: () => {
            token = undefined;
          },
        },
        () => 'this-browser',
      );
    };
  let app;
  try {
    app = await make();
  } catch {
    db = await openWasm();
    token = undefined;
    app = await make();
  }
  let timer = 0,
    at = kept?.at ?? Date.now();
  const keep = () => {
    clearTimeout(timer);
    timer = window.setTimeout(() => void save({ db: db.dump(), token, at }), 400);
  };
  if (!kept) keep();
  Object.assign(host, {
    preview: true,
    asset: (s: string) => (s.startsWith('/img/') ? `.${s}` : s),
    shareUrl: (p: string) => {
      const h = toHash(p);
      return (HOME || location.href.split('#')[0]!) + (h ? `#${h}` : '');
    },
    request: async (path: string, i: RequestInit) => {
      const r = await app.fetch(
        new Request(`http://impano.preview${path}`, { method: i.method, headers: i.headers, body: i.body }),
      );
      if (i.method !== 'GET') keep();
      return r;
    },
    reset: async () => {
      clearTimeout(timer);
      await clear();
      try {
        for (const k of ['impano:draft:1', 'impano:given', 'impano:reserved']) localStorage.removeItem(k);
        sessionStorage.clear();
      } catch {
        /* blocked */
      }
      history.replaceState(null, '', location.pathname + location.search);
      location.reload();
    },
  });
  // The browser's own history, so a phone's Back button closes a gift or goes back a page instead of leaving. Each entry remembers its full path, even where the address can't show it.
  type Spot = { pathname: string; search: string; hash: string; state: unknown; key: string };
  const spot = (to: To, state: unknown = null): Spot => {
    const p = typeof to === 'string' ? parsePath(to) : to;
    return {
      pathname: p.pathname || '/',
      search: p.search ?? '',
      hash: p.hash ?? '',
      state,
      key: crypto.randomUUID().slice(0, 8),
    };
  };
  const here = (): Spot => history.state?.spot ?? spot(fromHash(location.hash));
  const mark = (how: 'pushState' | 'replaceState', x: Spot) => {
    const h = toHash(x.pathname);
    history[how]({ spot: x }, '', h === null ? undefined : h ? `#${h}` : location.pathname + location.search);
  };
  let now = hot.path ? spot(hot.path) : here();
  mark('replaceState', now);
  function Address({ children }: { children: ReactNode }) {
    const [s, set] = useState({ location: now, action: NavigationType.Pop });
    const nav = useMemo(() => {
      const go = (action: NavigationType, x: Spot) => {
        now = x;
        set({ location: x, action });
      };
      return {
        createHref: (to: To) => (typeof to === 'string' ? to : createPath(to)),
        go: (n: number) => history.go(n),
        push: (to: To, state?: unknown) => {
          const x = spot(to, state);
          mark('pushState', x);
          go(NavigationType.Push, x);
        },
        replace: (to: To, state?: unknown) => {
          const x = spot(to, state);
          mark('replaceState', x);
          go(NavigationType.Replace, x);
        },
      };
    }, []);
    useEffect(() => {
      const f = () => {
        const x = here();
        if (!history.state?.spot) mark('replaceState', x);
        if (x.key !== now.key) {
          now = x;
          set({ location: x, action: NavigationType.Pop });
        }
      };
      addEventListener('popstate', f);
      addEventListener('hashchange', f);
      return () => {
        removeEventListener('popstate', f);
        removeEventListener('hashchange', f);
      };
    }, []);
    return (
      <Router location={s.location} navigationType={s.action} navigator={nav}>
        {children}
      </Router>
    );
  }
  (window as any).claude?.hot?.snapshot?.(() => ({ path: now.pathname + now.search }));
  createRoot(document.getElementById('root')!).render(
    <Address>
      <SessionProvider>
        <Toasts>
          <App />
        </Toasts>
      </SessionProvider>
    </Address>,
  );
}
const fail = (e: unknown) => {
  console.error(e);
  const b = document.querySelector('.boot span');
  if (b)
    b.textContent =
      'The demonstration couldn’t start in this browser. Try the latest Chrome, Safari or Firefox.';
};
const hot = (window as any).claude?.hot;
hot?.ready ? hot.ready((d: any) => start(d ?? {}).catch(fail)) : start(hot?.data ?? {}).catch(fail);
