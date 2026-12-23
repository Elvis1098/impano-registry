import { Hono } from 'hono';
import { z } from 'zod';
import { PAY_METHODS } from '../../shared/domain';
import { AppError, type Env, conflict, iso, notFound, rid } from '../core/env';
import { type C, type Vars, body, limit, normalPhone, phoneOpt, text } from '../core/http';
import { safeEqual } from '../core/crypto';
import { applyPaymentEvent, getItem, startGift, sweep } from '../services/gifting';
import { SandboxProvider } from '../services/payment-provider';
import { guestView } from '../services/registries';
import { notify, notifyAdmins } from '../services/notify';

const PRODUCT = `SELECT p.id,p.name,p.description,p.category,p.price,p.stock,p.image,t.name seller,t.location,t.delivery_note deliveryNote FROM products p JOIN retailers t ON t.id=p.retailer_id WHERE p.status='active' AND t.status='active'`;
export function publicRoutes(e: Env) {
  const r = new Hono<Vars>();
  r.get('/products', (c) => {
    const q = c.req.query('q')?.trim().slice(0, 60) ?? '', cat = c.req.query('category') ?? '', max = Number(c.req.query('max')) || 0;
    const sort = { low: 'p.price', high: 'p.price DESC', new: 'p.created_at DESC' }[c.req.query('sort') ?? ''] ?? 'wanted DESC, p.name';
    const like = `%${q.replace(/[%_\\]/g, '\\$&')}%`;
    return c.json(e.db.all(`${PRODUCT.replace('SELECT', "SELECT (SELECT count(*) FROM registry_items i WHERE i.product_id=p.id AND i.status='active') wanted,")}
      AND (?1='' OR p.name LIKE ?2 ESCAPE '\\' OR p.description LIKE ?2 ESCAPE '\\' OR t.name LIKE ?2 ESCAPE '\\') AND (?3='' OR p.category=?3) AND (?4=0 OR p.price<=?4) ORDER BY ${sort} LIMIT 200`, q, like, cat, max));
  });
  r.get('/products/:id', (c) => { const p = e.db.get(`${PRODUCT} AND p.id=?`, c.req.param('id')); if (!p) throw notFound('That gift'); return c.json(p); });

  r.get('/registries/search', limit(e, 'search', 60, 60_000), (c) => {
    const q = c.req.query('q')?.trim().slice(0, 60) ?? '';
    const like = `%${q.replace(/[%_\\]/g, '\\$&')}%`;
    return c.json(q.length === 1 ? [] : e.db.all("SELECT slug,title,hosts,occasion,event_date eventDate,cover FROM registries WHERE privacy='public' AND status='active' AND (title LIKE ?1 ESCAPE '\\' OR hosts LIKE ?1 ESCAPE '\\') ORDER BY created_at DESC LIMIT 24", like));
  });
  /** Private registries answer with the bare minimum until the right code is sent. */
  const open = (c: C) => {
    const g = e.db.get('SELECT * FROM registries WHERE slug=?', c.req.param('slug') ?? '');
    if (!g || g.status === 'blocked') throw notFound('That registry');
    if (g.privacy === 'private' && c.get('user')?.id !== g.owner_id) {
      const code = (c.req.header('x-registry-code') ?? '').trim().toUpperCase();
      if (!safeEqual(code, g.access_code)) throw new AppError(403, code ? 'wrong_code' : 'code_required', code ? 'That code doesn’t match. Check the message you were sent.' : `${g.hosts} set this registry to private.`);
    }
    return g;
  };
  r.get('/r/:slug', limit(e, 'registry', 120, 60_000), (c) => { const g = open(c); return c.json({ ...guestView(e, g), mine: c.get('user')?.id === g.owner_id, id: c.get('user')?.id === g.owner_id ? g.id : undefined }); });
  r.post('/r/:slug/seen', (c) => { const g = open(c); if (c.get('user')?.id !== g.owner_id) e.db.run('UPDATE registries SET views=views+1 WHERE id=?', g.id); return c.json({ ok: true }); });
  r.post('/r/:slug/shared', (c) => { e.db.run('UPDATE registries SET shares=shares+1 WHERE id=?', open(c).id); return c.json({ ok: true }); });

  const gift = z.object({
    amount: z.number().int('Use whole francs.').positive('Enter an amount.').optional(), qty: z.number().int().min(1).max(50).default(1),
    name: text(80, 'Tell them who it’s from.'), contact: phoneOpt.default(''), anonymous: z.boolean().default(false), message: text(400).default(''),
    method: z.enum(PAY_METHODS.map((m) => m.id) as [string, ...string[]]), phone: z.string().trim().default(''),
  }).superRefine((v, ctx) => {
    if (v.method === 'card') return;
    const p = normalPhone(v.phone), ok = v.method === 'momo' ? /^\+2507[89]/ : /^\+2507[23]/;
    if (!p || !ok.test(p)) ctx.addIssue({ code: 'custom', path: ['phone'], message: v.method === 'momo' ? 'Enter an MTN number starting 078 or 079.' : 'Enter an Airtel number starting 072 or 073.' });
  });
  r.post('/r/:slug/items/:id/gift', limit(e, 'gift', 20, 60_000), async (c) => { const g = open(c), b = await body(c, gift); return c.json(await startGift(e, g, c.req.param('id'), { ...b, phone: normalPhone(b.phone) ?? '' }), 201); });

  // External gifts: guests buy elsewhere, so all we can do is stop two people buying the same thing.
  r.post('/r/:slug/items/:id/claim', limit(e, 'gift', 20, 60_000), async (c) => {
    const g = open(c), b = await body(c, z.object({ name: text(80, 'Tell them who it’s from.'), contact: phoneOpt.default(''), anonymous: z.boolean().default(false), message: text(400).default('') }));
    if (g.status !== 'active') throw conflict('This registry is no longer taking gifts.');
    const token = rid(26);
    e.db.tx(() => {
      const it = getItem(e, g.id, c.req.param('id'));
      if (it.source !== 'external') throw conflict('This gift is bought on Impano.');
      if (it.state !== 'available') throw conflict('Someone else has just reserved this gift.', 'gone');
      e.db.run('INSERT INTO external_claims VALUES (?,?,?,?,?,?,?,?,?,?,?)', `cl_${rid()}`, token, it.id, g.id, b.name, b.contact, b.anonymous ? 1 : 0, b.message, 'reserved', null, iso(e));
      notify(e, g.owner_id, `${b.anonymous ? 'Someone' : b.name} reserved ${it.name}`, 'They’ll buy it directly from the other shop.', `/me/r/${g.id}`);
    });
    return c.json({ token }, 201);
  });
  const claim = (t: string) => { const x = e.db.get('SELECT c.*, i.name item, i.image, i.url, i.seller, i.price, r.slug, r.title, r.hosts, r.owner_id FROM external_claims c JOIN registry_items i ON i.id=c.item_id JOIN registries r ON r.id=c.registry_id WHERE c.token=?', t); if (!x) throw notFound('That reservation'); return x; };
  r.get('/claims/:token', (c) => { const x = claim(c.req.param('token')); return c.json({ item: x.item, image: x.image, url: x.url, seller: x.seller, price: x.price, slug: x.slug, title: x.title, hosts: x.hosts, status: x.status, name: x.name }); });
  r.post('/claims/:token', async (c) => {
    const x = claim(c.req.param('token')), b = await body(c, z.object({ status: z.enum(['bought', 'released']) }));
    if (!e.db.run("UPDATE external_claims SET status=? WHERE id=? AND status='reserved'", b.status, x.id)) throw conflict('This reservation has already been updated.');
    if (b.status === 'bought') notify(e, x.owner_id, `${x.anonymous ? 'Someone' : x.name} bought ${x.item}`, `From ${x.seller || 'another shop'}`, `/me/r/${x.registry_id}?tab=thanks`);
    return c.json({ ok: true });
  });

  // Receipts: the token is the credential, so guests can follow their gift without an account.
  const receipt = (t: string) => { sweep(e); const x = e.db.get(`SELECT c.*, i.name item, i.image, o.number, o.status o_status, o.total, o.is_group, o.qty, o.hold_reason, r.slug, r.title, r.hosts, r.shortfall, rt.name seller, rt.delivery_note, p.method, p.status p_status, p.failure, p.provider_ref, p.payer_hint
      FROM contributions c JOIN registry_items i ON i.id=c.item_id JOIN orders o ON o.id=c.order_id JOIN registries r ON r.id=c.registry_id JOIN retailers rt ON rt.id=o.retailer_id JOIN payments p ON p.contribution_id=c.id WHERE c.token=?`, t); if (!x) throw notFound('That receipt'); return x; };
  r.get('/receipts/:token', (c) => {
    const x = receipt(c.req.param('token'));
    const raised = e.db.get<{ s: number }>("SELECT coalesce(sum(amount),0) s FROM contributions WHERE order_id=? AND status='confirmed'", x.order_id)!.s;
    const refund = e.db.get('SELECT status, reason, amount, completed_at FROM refunds WHERE contribution_id=?', x.id);
    const dispute = e.db.get('SELECT topic, status, resolution FROM disputes WHERE contribution_id=? ORDER BY created_at DESC', x.id);
    return c.json({ item: x.item, itemId: x.item_id, image: x.image, amount: x.amount, qty: x.qty, total: x.total, raised, group: !!x.is_group, status: x.status, orderNumber: x.number, orderStatus: x.o_status, holdReason: x.hold_reason, holdUntil: x.hold_until, slug: x.slug, title: x.title, hosts: x.hosts, shortfall: x.shortfall, seller: x.seller, deliveryNote: x.delivery_note,
      payment: { method: x.method, status: x.p_status, failure: x.failure, payer: x.payer_hint, resume: x.p_status === 'pending' && e.payments.test ? `/sandbox/${x.provider_ref}` : null }, name: x.name, anonymous: !!x.anonymous, message: x.message, at: x.confirmed_at ?? x.created_at, refund: refund ?? null, dispute: dispute ?? null,
      events: e.db.all('SELECT status, note, created_at at FROM order_events WHERE order_id=? ORDER BY created_at, rowid', x.order_id) });
  });
  r.post('/receipts/:token/problem', limit(e, 'problem', 6, 60_000), async (c) => {
    const x = receipt(c.req.param('token')), b = await body(c, z.object({ topic: text(60, 'Choose what went wrong.'), details: text(1000, 'Tell us what happened.') }));
    if (!['confirmed', 'refund_due'].includes(x.status)) throw conflict('There’s no completed payment to report a problem with.');
    if (e.db.get("SELECT 1 FROM disputes WHERE contribution_id=? AND status='open'", x.id)) throw conflict('We already have your report and are looking into it.');
    e.db.run('INSERT INTO disputes (id,order_id,contribution_id,opened_by,topic,details,created_at) VALUES (?,?,?,?,?,?,?)', `ds_${rid()}`, x.order_id, x.id, `Guest: ${x.name}`, b.topic, b.details, iso(e));
    notifyAdmins(e, `Problem reported on ${x.number}`, b.topic, '/admin/disputes');
    return c.json({ ok: true }, 201);
  });

  r.post('/webhooks/payments/:provider', async (c) => {
    if (c.req.param('provider') !== e.payments.id) throw notFound('That provider');
    let ev; try { ev = await e.payments.parseWebhook(await c.req.text(), c.req.header('x-signature') ?? ''); } catch { throw new AppError(401, 'bad_signature', 'Signature check failed.'); }
    applyPaymentEvent(e, ev); return c.json({ ok: true });
  });
  if (e.payments instanceof SandboxProvider) {
    const sb = e.payments;
    const pay = (ref: string) => { sweep(e); const p = e.db.get('SELECT p.*, c.token, c.name, i.name item FROM payments p JOIN contributions c ON c.id=p.contribution_id JOIN registry_items i ON i.id=c.item_id WHERE p.provider_ref=?', ref); if (!p) throw notFound('That payment'); return p; };
    r.get('/sandbox/:ref', (c) => { const p = pay(c.req.param('ref')); return c.json({ amount: p.amount, method: p.method, status: p.status, item: p.item, payer: p.payer_hint, token: p.token }); });
    r.post('/sandbox/:ref', async (c) => {
      const p = pay(c.req.param('ref')), b = await body(c, z.object({ outcome: z.enum(['approve', 'decline']) }));
      const w = await sb.simulate(p.provider_ref, b.outcome);
      applyPaymentEvent(e, await sb.parseWebhook(w.body, w.signature));
      return c.json({ token: p.token });
    });
  }
  return r;
}
