import fs from 'node:fs';
import path from 'node:path';
import { serve } from '@hono/node-server';
import { getConnInfo } from '@hono/node-server/conninfo';
import { serveStatic } from '@hono/node-server/serve-static';
import { Hono } from 'hono';
import { compress } from 'hono/compress';
import { deleteCookie, getCookie, setCookie } from 'hono/cookie';
import { BRAND } from '../../shared/brand';
import { rwf } from '../../shared/domain';
import { listItems } from '../services/gifting';
import { createApi } from '../app';
import type { SessionTransport } from '../core/http';
import { nodeEnv } from './env';
const env = await nodeEnv(),
  port = Number(process.env.PORT ?? 4000),
  proxied = process.env.TRUST_PROXY === '1';
const NAME = env.secureCookies ? '__Host-impano' : 'impano';
const session: SessionTransport = {
  read: (c) => getCookie(c, NAME),
  write: (c, t, maxAge) =>
    setCookie(c, NAME, t, { httpOnly: true, sameSite: 'Lax', secure: env.secureCookies, path: '/', maxAge }),
  clear: (c) => {
    deleteCookie(c, NAME, { path: '/', secure: env.secureCookies });
  },
};
const api = createApi(
  env,
  session,
  (c) =>
    (proxied && c.req.header('x-forwarded-for')?.split(',').at(-1)?.trim()) ||
    getConnInfo(c as any).remote.address ||
    'local',
);
const app = new Hono();
app.use('*', compress());
app.use('*', async (c, next) => {
  await next();
  c.header('X-Content-Type-Options', 'nosniff');
  c.header('Referrer-Policy', 'strict-origin-when-cross-origin');
  c.header('X-Frame-Options', 'DENY');
  c.header(
    'Content-Security-Policy',
    "default-src 'self'; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; font-src 'self' data:; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'",
  );
  if (env.secureCookies) c.header('Strict-Transport-Security', 'max-age=31536000');
});
app.route('/', api as any);
app.use(
  '/uploads/*',
  serveStatic({
    root: path.relative(process.cwd(), path.dirname(env.uploads)) || '.',
    onFound: (_p, c) => c.header('Cache-Control', 'public, max-age=31536000, immutable'),
  }),
);
app.use(
  '/assets/*',
  serveStatic({
    root: 'dist',
    onFound: (_p, c) => c.header('Cache-Control', 'public, max-age=31536000, immutable'),
  }),
);
app.use(
  '/img/*',
  serveStatic({ root: 'dist', onFound: (_p, c) => c.header('Cache-Control', 'public, max-age=86400') }),
);
app.use('/favicon.svg', serveStatic({ root: 'dist' }));
const isTaken = (i: { state: string }) => i.state === 'gifted' || i.state === 'claimed';
const esc = (s: string) =>
  s.replace(/[&<>"]/g, (x) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[x]!);
/** WhatsApp and friends read these tags, not our JavaScript, so shared registry links get a real title and picture. */
app.get('*', (c) => {
  let html: string;
  try {
    html = fs.readFileSync('dist/index.html', 'utf8');
  } catch {
    return c.text('Run “npm run build” first.', 503);
  }
  if (/\.\w{2,5}$/.test(c.req.path)) return c.notFound();
  const slug = /^\/r\/([\w-]+)/.exec(c.req.path)?.[1],
    g = slug ? env.db.get('SELECT * FROM registries WHERE slug=?', slug) : undefined;
  const origin = process.env.PUBLIC_URL ?? new URL(c.req.url).origin,
    hidden = !g || g.privacy === 'private' || g.status === 'blocked';
  const gid = slug && /^\/r\/[\w-]+\/goal\/([\w-]+)/.exec(c.req.path)?.[1],
    goal =
      gid && g && !hidden
        ? env.db.get("SELECT * FROM goals WHERE id=? AND registry_id=? AND status<>'removed'", gid, g.id)
        : undefined;
  // A link to one gift says which gift, so the message a friend gets is worth opening.
  const iid = slug && /^\/r\/[\w-]+\/(?:g|give)\/(it_[\w-]+)/.exec(c.req.path)?.[1],
    item = iid && g && !hidden ? listItems(env, g.id).find((i) => i.id === iid) : undefined;
  const title = item
    ? `${item.name}: a gift for ${g!.hosts}`
    : goal
      ? `${goal.title}: ${g!.hosts}`
      : slug
        ? hidden
          ? 'You’re invited to a gift registry'
          : `${g.title}: gift registry`
        : `${BRAND.name}: gift registries for every occasion`;
  const desc = item
    ? isTaken(item)
      ? 'This one has been given. See what else is on the list.'
      : item.raised > 0
        ? `${rwf(item.share - item.raised)} to go. Any amount helps.`
        : item.group
          ? `${item.price ? `${rwf(item.price)}. ` : ''}Give all of it, or any part.`
          : `See it on ${g!.hosts}’s registry.`
    : goal
      ? (goal.why || `Help ${g!.hosts} make it happen. Any amount counts.`).slice(0, 180)
      : slug
        ? hidden
          ? 'Open the link to see it.'
          : (g.story || `See what ${g.hosts} would love, and give together.`).slice(0, 180)
        : BRAND.tagline;
  const pic = item?.image || (goal?.image ?? g?.cover),
    img = hidden || !pic?.startsWith('/') ? '/img/s/hero.jpg' : pic;
  const tags = `<title>${esc(title)}</title><meta name="description" content="${esc(desc)}"><meta property="og:type" content="website"><meta property="og:site_name" content="${BRAND.name}"><meta property="og:title" content="${esc(title)}"><meta property="og:description" content="${esc(desc)}"><meta property="og:image" content="${esc(origin + img)}"><meta name="twitter:card" content="summary_large_image">${slug && (g?.privacy !== 'public' || goal?.visibility === 'private') ? '<meta name="robots" content="noindex">' : ''}`;
  const known = !slug || g;
  return c.html(
    html.replace(/<title>[\s\S]*?<\/title>/, () => tags),
    known ? 200 : 404,
  );
});
// The demonstration's passwords are printed in the README, so it's only offered to this computer unless someone says otherwise.
const hostname = process.env.HOST ?? (env.demo && process.env.DEMO_MODE !== '1' ? '127.0.0.1' : undefined);
serve({ fetch: app.fetch, port, hostname }, () =>
  console.log(
    `Impano is running at http://localhost:${port}${env.demo ? ' (demonstration data, test payments)' : ''}`,
  ),
);
