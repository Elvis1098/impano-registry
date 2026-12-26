/**
 * Runs the whole product inside one page: the same screens talking to the same API code, with SQLite in WebAssembly
 * in place of the server. Nothing leaves the browser, so a registry made here exists only here.
 */
import { createRoot } from 'react-dom/client';
import { useEffect } from 'react';
import { MemoryRouter, useLocation, useNavigate } from 'react-router';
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
const toHash = (p: string) => { const g = /^\/r\/([\w-]+)\/goal\/(gl_\w+)$/.exec(p.split('?')[0]!); if (g) return `goal-${g[2]}-${g[1]}`; const m = /^\/(r|receipt|reserved)\/([\w-]+)$/.exec(p.split('?')[0]!); return m ? `${m[1]}-${m[2]}` : p === '/' ? '' : /^\/(find|gifts|given|help|sell|login|create)$/.test(p) ? p.slice(1) : null; };
const fromHash = (h: string) => { const x = h.replace(/^#/, ''), g = /^goal-(gl_[a-z0-9]+)-([\w-]+)$/i.exec(x); if (g) return `/r/${g[2]}/goal/${g[1]}`; const m = /^(r|receipt|reserved)-([\w-]+)$/.exec(x); return m ? `/${m[1]}/${m[2]}` : /^(find|gifts|given|help|sell|login|create)$/.test(x) ? `/${x}` : '/'; };
async function start(hot: { path?: string }) {
  let kept = await load(), token = kept?.token, db = await openWasm(kept?.db).catch(() => openWasm());
  const secret = crypto.randomUUID(), make = async () => { const env: Env = { db, demo: true, secureCookies: false, clock: { now: () => Date.now() }, fetchLink: null, inlineImages: true, payments: new SandboxProvider(secret), storage: { saveImage: async (b, mime) => { let s = ''; for (let i = 0; i < b.length; i += 8192) s += String.fromCharCode(...b.subarray(i, i + 8192)); return `data:${mime};base64,${btoa(s)}`; } } }; if (migrate(db)) await seedDemo(env); return createApi(env, { read: () => token, write: (_c, t) => { token = t; }, clear: () => { token = undefined; } }, () => 'this-browser'); };
  let app; try { app = await make(); } catch { db = await openWasm(); token = undefined; app = await make(); }
  let timer = 0, at = kept?.at ?? Date.now(); const keep = () => { clearTimeout(timer); timer = window.setTimeout(() => void save({ db: db.dump(), token, at }), 400); }; if (!kept) keep();
  Object.assign(host, {
    preview: true, asset: (s: string) => (s.startsWith('/img/') ? `.${s}` : s), shareUrl: (p: string) => { const h = toHash(p); return (HOME || location.href.split('#')[0]!) + (h ? `#${h}` : ''); },
    request: async (path: string, i: RequestInit) => { const r = await app.fetch(new Request(`http://impano.preview${path}`, { method: i.method, headers: i.headers, body: i.body })); if (i.method !== 'GET') keep(); return r; },
    reset: async () => { clearTimeout(timer); await clear(); try { for (const k of ['impano:draft:1', 'impano:given']) localStorage.removeItem(k); sessionStorage.clear(); } catch { /* blocked */ } location.hash = ''; location.reload(); },
  });
  let path = '/';
  function Address() {
    const l = useLocation(), nav = useNavigate(); path = l.pathname + l.search;
    useEffect(() => { const h = toHash(l.pathname); if (h !== null && h !== location.hash.slice(1)) history.replaceState(null, '', h ? `#${h}` : location.pathname + location.search); }, [l.pathname]);
    useEffect(() => { const f = () => { const p = fromHash(location.hash); if (location.hash && toHash(path) !== location.hash.slice(1)) nav(p); }; addEventListener('hashchange', f); return () => removeEventListener('hashchange', f); }, [nav]);
    return null;
  }
  (window as any).claude?.hot?.snapshot?.(() => ({ path }));
  createRoot(document.getElementById('root')!).render(<MemoryRouter initialEntries={[hot.path ?? fromHash(location.hash)]}><Address /><SessionProvider><Toasts><App /></Toasts></SessionProvider></MemoryRouter>);
}
const fail = (e: unknown) => { console.error(e); const b = document.querySelector('.boot span'); if (b) b.textContent = 'The demonstration couldn’t start in this browser. Try the latest Chrome, Safari or Firefox.'; };
const hot = (window as any).claude?.hot; hot?.ready ? hot.ready((d: any) => start(d ?? {}).catch(fail)) : start(hot?.data ?? {}).catch(fail);
