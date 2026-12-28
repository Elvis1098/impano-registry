import type { Context, MiddlewareHandler } from 'hono';
import { z } from 'zod';
import { AppError, type Env, type Row, iso, rid } from './env';
import { sha256 } from './crypto';
export type User = {
  id: string;
  role: 'customer' | 'retailer' | 'admin';
  name: string;
  email: string | null;
  phone: string | null;
  retailer_id: string | null;
};
export type Vars = { Variables: { user: User | null; clientKey: string } };
export type C = Context<Vars>;
/** How the session token travels. Node uses an HttpOnly cookie; the in-browser preview keeps it in memory. */
export interface SessionTransport {
  read(c: C): string | undefined;
  write(c: C, token: string, maxAge: number): void;
  clear(c: C): void;
}

export async function body<T extends z.ZodType>(c: C, schema: T): Promise<z.output<T>> {
  let raw: unknown;
  try {
    raw = await c.req.json();
  } catch {
    throw new AppError(400, 'bad_json', 'The request could not be read.');
  }
  const r = schema.safeParse(raw);
  if (r.success) return r.data;
  const fields: Record<string, string> = {};
  for (const i of r.error.issues) fields[i.path.join('.') || '_'] ??= i.message;
  throw new AppError(422, 'invalid', 'Please check the highlighted fields.', fields);
}
export const SESSION_DAYS = 30;
export async function openSession(e: Env, t: SessionTransport, c: C, userId: string) {
  const token = rid(40);
  e.db.run(
    'INSERT INTO sessions VALUES (?,?,?,?)',
    await sha256(token),
    userId,
    iso(e, SESSION_DAYS * 864e5),
    iso(e),
  );
  e.db.run('DELETE FROM sessions WHERE expires_at < ?', iso(e));
  t.write(c, token, SESSION_DAYS * 86400);
}
export const loadUser =
  (e: Env, t: SessionTransport): MiddlewareHandler<Vars> =>
  async (c, next) => {
    const token = t.read(c);
    const u = token
      ? e.db.get<Row>(
          "SELECT u.id,u.role,u.name,u.email,u.phone,u.retailer_id FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.token_hash=? AND s.expires_at>? AND u.status='active'",
          await sha256(token),
          iso(e),
        )
      : undefined;
    c.set('user', (u as User) ?? null);
    await next();
  };
export function me(c: C): User {
  const u = c.get('user');
  if (!u) throw new AppError(401, 'signed_out', 'Please sign in to continue.');
  return u;
}
export const need =
  (role: User['role']): MiddlewareHandler<Vars> =>
  async (c, next) => {
    if (me(c).role !== role) throw new AppError(403, 'forbidden', 'You don’t have access to this area.');
    await next();
  };
/** Sliding window, per process. Put a shared store behind this before running more than one instance. */
const hits = new Map<string, number[]>();
export const limit =
  (_e: Env, name: string, max: number, windowMs: number): MiddlewareHandler<Vars> =>
  async (c, next) => {
    const k = `${name}:${c.get('clientKey')}`,
      now = Date.now(),
      list = (hits.get(k) ?? []).filter((t) => t > now - windowMs);
    if (list.length >= max)
      throw new AppError(429, 'slow_down', 'Too many attempts. Please wait a minute and try again.');
    list.push(now);
    hits.set(k, list);
    if (hits.size > 20000) hits.clear();
    await next();
  };
/** Counts failures only, so guessing is slowed without getting in the way of people who have the right answer. */
export const misses = (name: string, max: number, windowMs: number) => ({
  check(key: string) {
    const k = `${name}:${key}`,
      list = (hits.get(k) ?? []).filter((t) => t > Date.now() - windowMs);
    if (list.length >= max)
      throw new AppError(
        429,
        'slow_down',
        'Too many wrong attempts. Please wait a few minutes and try again.',
      );
  },
  add(key: string) {
    const k = `${name}:${key}`;
    hits.set(k, [...(hits.get(k) ?? []).filter((t) => t > Date.now() - windowMs), Date.now()]);
  },
});
/** Rwandan numbers in any common form become +2507…; other countries need their +code. */
export function normalPhone(s: string): string | null {
  const d = s.replace(/[\s().-]/g, '');
  if (/^0?7[2389]\d{7}$/.test(d)) return `+250${d.replace(/^0/, '')}`;
  if (/^(\+|00)?2507[2389]\d{7}$/.test(d)) return `+${d.replace(/^(\+|00)/, '')}`;
  if (/^(\+|00)(?!250)[1-9]\d{7,13}$/.test(d)) return `+${d.replace(/^(\+|00)/, '')}`;
  return null;
}
export const text = (max: number, msg?: string) =>
  (msg ? z.string().trim().min(1, msg) : z.string().trim()).max(max, `Keep this under ${max} characters.`);
export const phoneOpt = z
  .string()
  .trim()
  .transform((v, ctx) => {
    if (!v) return '';
    const p = normalPhone(v);
    if (!p) {
      ctx.addIssue({
        code: 'custom',
        message: 'Enter a phone number like 078 812 3456, or include the country code.',
      });
      return z.NEVER;
    }
    return p;
  });
