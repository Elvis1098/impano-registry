import { Hono } from 'hono';
import { z } from 'zod';
import { AppError, type Env, conflict, iso, rid, slugify } from '../core/env';
import { hashPassword, sha256, verifyPassword } from '../core/crypto';
import {
  type C,
  type SessionTransport,
  type Vars,
  body,
  limit,
  me,
  misses,
  normalPhone,
  openSession,
  text,
} from '../core/http';
import { notifyAdmins } from '../services/notify';
const login = z.string().trim().min(1, 'Enter your phone number or email.');
const password = z.string().min(8, 'Use at least 8 characters.').max(200);
/** People sign in with whichever they gave us: a phone number or an email address. */
function identity(v: string): { email: string | null; phone: string | null } | null {
  if (v.includes('@')) return z.email().safeParse(v).success ? { email: v.toLowerCase(), phone: null } : null;
  const p = normalPhone(v);
  return p ? { email: null, phone: p } : null;
}
export function authRoutes(e: Env, t: SessionTransport) {
  const r = new Hono<Vars>();
  const session = (c: C) => {
    const u = c.get('user');
    return {
      user: u && {
        id: u.id,
        name: u.name,
        role: u.role,
        email: u.email,
        phone: u.phone,
        photo: e.db.get<{ photo: string }>('SELECT photo FROM users WHERE id=?', u.id)!.photo,
      },
      unread: u
        ? e.db.get<{ n: number }>(
            'SELECT count(*) n FROM notifications WHERE user_id=? AND read_at IS NULL',
            u.id,
          )!.n
        : 0,
      demo: e.demo,
      testPayments: e.payments.test,
    };
  };
  const wrong = misses('password', 15, 15 * 60_000);
  let decoy: Promise<string> | undefined;
  r.get('/session', (c) => c.json(session(c)));
  r.post('/login', limit(e, 'login', 12, 60_000), async (c) => {
    const b = await body(c, z.object({ login, password: z.string().min(1, 'Enter your password.') }));
    const id = identity(b.login),
      account = `${id?.email ?? id?.phone}:${c.get('clientKey')}`;
    wrong.check(account);
    const u =
      id &&
      e.db.get("SELECT * FROM users WHERE (email=? OR phone=?) AND status='active'", id.email, id.phone);
    // Same work either way, so timing doesn't reveal which accounts exist.
    const ok = await verifyPassword(b.password, u?.password_hash ?? (await (decoy ??= hashPassword(rid()))));
    if (!u || !ok) wrong.add(account);
    if (!u || !ok)
      throw new AppError(401, 'bad_login', 'That phone number or email and password don’t match.');
    await openSession(e, t, c, u.id);
    c.set('user', u as any);
    return c.json(session(c));
  });
  const createUser = async (
    c: C,
    name: string,
    who: string,
    pw: string,
    role: 'customer' | 'retailer',
    retailerId: string | null,
  ) => {
    const id = identity(who);
    if (!id)
      throw new AppError(422, 'invalid', 'Please check the highlighted fields.', {
        login: 'Enter a phone number like 078 812 3456, or an email address.',
      });
    const free = () => {
      if (e.db.get('SELECT 1 FROM users WHERE email=? OR phone=?', id.email, id.phone))
        throw new AppError(422, 'taken', 'You already have an account.', {
          login: 'There’s already an account with this. Sign in instead.',
        });
    };
    free();
    const u = { id: `us_${rid()}`, role, name, ...id, retailer_id: retailerId };
    const hash = await hashPassword(pw);
    free(); // Checked again: someone tapping twice gets the same answer as someone who was slower.
    e.db.run(
      'INSERT INTO users (id,role,name,email,phone,password_hash,retailer_id,created_at) VALUES (?,?,?,?,?,?,?,?)',
      u.id,
      role,
      name,
      id.email,
      id.phone,
      hash,
      retailerId,
      iso(e),
    );
    await openSession(e, t, c, u.id);
    c.set('user', u);
  };
  r.post('/signup', limit(e, 'signup', 8, 60_000), async (c) => {
    const b = await body(c, z.object({ name: text(80, 'Enter your name.'), login, password }));
    await createUser(c, b.name, b.login, b.password, 'customer', null);
    return c.json(session(c), 201);
  });
  r.post('/retailer-application', limit(e, 'signup', 8, 60_000), async (c) => {
    const b = await body(
      c,
      z.object({
        business: text(80, 'Enter your business name.'),
        location: text(120, 'Tell us where you’re based.'),
        tagline: text(120, 'Tell us what you sell.'),
        name: text(80, 'Enter your name.'),
        login,
        password,
      }),
    );
    if (c.get('user')) throw conflict('Sign out first: a shop needs its own account.');
    const id = identity(b.login),
      rt = `rt_${rid()}`;
    let slug = slugify(b.business) || rt;
    if (e.db.get('SELECT 1 FROM retailers WHERE slug=?', slug)) slug += `-${rid(4)}`;
    e.db.run(
      "INSERT INTO retailers (id,slug,name,tagline,location,contact_name,phone,email,status,created_at) VALUES (?,?,?,?,?,?,?,?,'pending',?)",
      rt,
      slug,
      b.business,
      b.tagline,
      b.location,
      b.name,
      id?.phone ?? null,
      id?.email ?? null,
      iso(e),
    );
    try {
      await createUser(c, b.name, b.login, b.password, 'retailer', rt);
    } catch (x) {
      e.db.run('DELETE FROM retailers WHERE id=?', rt);
      throw x;
    }
    notifyAdmins(e, `${b.business} applied to sell`, b.location, '/admin/retailers');
    return c.json(session(c), 201);
  });
  /** Changing it signs out every other device, which is usually why someone changes it. */
  r.post('/password', limit(e, 'password', 8, 60_000), async (c) => {
    const u = me(c),
      b = await body(
        c,
        z.object({ current: z.string().min(1, 'Enter your current password.').max(200), next: password }),
      );
    if (
      !(await verifyPassword(
        b.current,
        e.db.get<{ password_hash: string }>('SELECT password_hash FROM users WHERE id=?', u.id)!
          .password_hash,
      ))
    )
      throw new AppError(422, 'invalid', 'Please check the highlighted fields.', {
        current: 'That isn’t your current password.',
      });
    e.db.run('UPDATE users SET password_hash=? WHERE id=?', await hashPassword(b.next), u.id);
    e.db.run('DELETE FROM sessions WHERE user_id=?', u.id);
    await openSession(e, t, c, u.id);
    return c.json({ ok: true });
  });
  /** Always answers the same way, so it can't be used to find out who has an account. */
  r.post('/recover', limit(e, 'recover', 10, 10 * 60_000), async (c) => {
    const b = await body(c, z.object({ login })),
      id = identity(b.login);
    if (!id)
      throw new AppError(422, 'invalid', 'Please check the highlighted fields.', {
        login: 'Enter a phone number like 078 812 3456, or an email address.',
      });
    const u = e.db.get(
      "SELECT id, name, role FROM users WHERE (email=? OR phone=?) AND status='active'",
      id.email,
      id.phone,
    );
    if (
      u &&
      u.role !== 'admin' &&
      !e.db.get(
        'SELECT 1 FROM recoveries WHERE user_id=? AND used_at IS NULL AND created_at>?',
        u.id,
        iso(e, -864e5),
      )
    ) {
      e.db.run('INSERT INTO recoveries (id,user_id,created_at) VALUES (?,?,?)', `rv_${rid()}`, u.id, iso(e));
      notifyAdmins(
        e,
        `${u.name} can’t sign in`,
        'Send them a link to set a new password.',
        '/admin/recoveries',
      );
    }
    return c.json({ ok: true });
  });
  r.post('/reset', limit(e, 'recover', 10, 10 * 60_000), async (c) => {
    const b = await body(c, z.object({ token: z.string().max(60), password })),
      hash = await hashPassword(b.password),
      th = await sha256(b.token);
    const v = e.db.tx(() => {
      const x = e.db.get(
        'SELECT v.*, u.status FROM recoveries v JOIN users u ON u.id=v.user_id WHERE v.token_hash=? AND v.used_at IS NULL AND v.expires_at>?',
        th,
        iso(e),
      );
      if (!x || x.status !== 'active')
        throw conflict('This link has been used or has run out. Ask for a new one.');
      e.db.run('UPDATE recoveries SET used_at=? WHERE id=?', iso(e), x.id);
      e.db.run('UPDATE users SET password_hash=? WHERE id=?', hash, x.user_id);
      e.db.run('DELETE FROM sessions WHERE user_id=?', x.user_id);
      return x;
    });
    await openSession(e, t, c, v.user_id);
    c.set(
      'user',
      e.db.get('SELECT id,role,name,email,phone,retailer_id FROM users WHERE id=?', v.user_id) as any,
    );
    return c.json(session(c));
  });
  r.post('/logout', async (c) => {
    const tok = t.read(c);
    t.clear(c);
    if (tok) e.db.run('DELETE FROM sessions WHERE token_hash=?', await sha256(tok));
    return c.json({ ok: true });
  });
  r.get('/notifications', (c) =>
    c.json(
      e.db.all(
        'SELECT id,title,body,href,read_at,created_at FROM notifications WHERE user_id=? ORDER BY created_at DESC, rowid DESC LIMIT 40',
        me(c).id,
      ),
    ),
  );
  r.post('/notifications/read', (c) => {
    e.db.run('UPDATE notifications SET read_at=? WHERE user_id=? AND read_at IS NULL', iso(e), me(c).id);
    return c.json({ ok: true });
  });
  return r;
}
