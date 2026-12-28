import { Hono } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { AppError, type Env } from './core/env';
import { type C, type SessionTransport, type Vars, loadUser } from './core/http';
import { adminRoutes } from './routes/admin';
import { authRoutes } from './routes/auth';
import { linkRoutes, ownerRoutes } from './routes/owner';
import { publicRoutes } from './routes/public';
import { retailerRoutes } from './routes/retailer';
/** The whole API as one fetch handler. It has no Node dependencies, so the same code runs in a browser tab for the preview. */
export function createApi(e: Env, session: SessionTransport, clientKey: (c: C) => string) {
  const app = new Hono<Vars>().basePath('/api');
  app.use('*', async (c, next) => {
    c.set('clientKey', clientKey(c));
    // Cross-site requests can't set a JSON content type without a preflight we never grant; Origin is checked as well.
    if (!['GET', 'HEAD'].includes(c.req.method) && !c.req.path.startsWith('/api/webhooks/')) {
      const o = c.req.header('origin');
      if (
        o &&
        o !== 'null' &&
        (URL.canParse(o) ? new URL(o).host : '') !==
          (c.req.header('x-forwarded-host') ?? c.req.header('host') ?? new URL(c.req.url).host)
      )
        throw new AppError(403, 'origin', 'That request came from another site.');
      if (c.req.method !== 'DELETE' && !(c.req.header('content-type') ?? '').startsWith('application/json'))
        throw new AppError(400, 'content_type', 'Send JSON.');
    }
    await next();
    c.header('Cache-Control', 'no-store');
  });
  // Counts the bytes as they arrive, so leaving out the length doesn't get around it.
  app.use(
    '*',
    bodyLimit({
      maxSize: 4_000_000,
      onError: () => {
        throw new AppError(422, 'too_big', 'That’s too large to send.');
      },
    }),
  );
  app.use('*', loadUser(e, session));
  app.route('/auth', authRoutes(e, session));
  app.route('/link', linkRoutes(e));
  app.route('/me', ownerRoutes(e));
  app.route('/retailer', retailerRoutes(e));
  app.route('/admin', adminRoutes(e));
  app.route('/', publicRoutes(e));
  app.notFound((c) =>
    c.json({ error: { code: 'not_found', message: 'There’s nothing at that address.' } }, 404),
  );
  app.onError((x, c) => {
    if (x instanceof AppError)
      return c.json({ error: { code: x.code, message: x.message, fields: x.fields } }, x.status);
    console.error(x);
    return c.json(
      { error: { code: 'server', message: 'Something went wrong on our side. Please try again.' } },
      500,
    );
  });
  return app;
}
