import { Hono } from 'hono';
import { z } from 'zod';
import { DEFAULT_COMMISSION_BPS } from '../../shared/domain';
import { type Env, conflict, iso, notFound, rid } from '../core/env';
import { type C, type Vars, body, me, need, text } from '../core/http';
import { sweep } from '../services/gifting';
import { payable, reconcile, recordPayout } from '../services/ledger';
import { cancelOrder, processRefund, retryHeld } from '../services/orders';
import { notifyRetailer } from '../services/notify';
export function adminRoutes(e: Env) {
  const r = new Hono<Vars>();
  r.use('*', need('admin'));
  const log = (c: C, action: string, target: string) => e.db.run('INSERT INTO audit_log VALUES (?,?,?,?,?)', `al_${rid()}`, me(c).id, action, target, iso(e));
  const n = (sql: string, ...p: any[]) => e.db.get<{ n: number }>(sql, ...p)!.n;
  const LIST: Record<string, string> = {
    users: `SELECT u.id,u.name,u.email,u.phone,u.role,u.status,u.created_at at,(SELECT count(*) FROM registries g WHERE g.owner_id=u.id) registries,t.name shop FROM users u LEFT JOIN retailers t ON t.id=u.retailer_id ORDER BY u.created_at DESC`,
    registries: `SELECT g.id,g.slug,g.title,g.occasion,g.privacy,g.status,g.event_date date,g.views,g.created_at at,u.name owner,(SELECT count(*) FROM registry_items i WHERE i.registry_id=g.id AND i.status='active') items,(SELECT coalesce(sum(amount),0) FROM contributions c WHERE c.registry_id=g.id AND c.status='confirmed') raised FROM registries g JOIN users u ON u.id=g.owner_id ORDER BY g.created_at DESC`,
    products: `SELECT p.id,p.name,p.category,p.price,p.stock,p.status,p.image,t.name shop,(SELECT count(*) FROM registry_items i WHERE i.product_id=p.id AND i.status='active') wanted FROM products p JOIN retailers t ON t.id=p.retailer_id ORDER BY wanted DESC,p.name`,
    orders: `SELECT o.id,o.number,o.status,o.hold_reason hold,o.total,o.updated_at at,o.created_at created,i.name item,t.name shop,g.title registry,g.slug,(SELECT coalesce(sum(amount),0) FROM contributions c WHERE c.order_id=o.id AND c.status='confirmed') raised FROM orders o JOIN registry_items i ON i.id=o.item_id JOIN retailers t ON t.id=o.retailer_id JOIN registries g ON g.id=o.registry_id ORDER BY o.updated_at DESC`,
    payments: `SELECT p.id,p.amount,p.method,p.status,p.failure,p.provider,p.provider_ref ref,p.payer_hint payer,p.created_at at,c.name,c.anonymous,c.status gift,o.number,i.name item FROM payments p JOIN contributions c ON c.id=p.contribution_id JOIN orders o ON o.id=c.order_id JOIN registry_items i ON i.id=c.item_id ORDER BY p.created_at DESC`,
    refunds: `SELECT f.id,f.amount,f.reason,f.status,f.created_at at,f.completed_at done,c.name,c.contact,o.number,i.name item,p.method FROM refunds f JOIN contributions c ON c.id=f.contribution_id JOIN orders o ON o.id=f.order_id JOIN registry_items i ON i.id=o.item_id JOIN payments p ON p.id=f.payment_id ORDER BY f.status='succeeded', f.created_at DESC`,
    disputes: `SELECT d.id,d.topic,d.details,d.status,d.opened_by openedBy,d.resolution,d.created_at at,o.id orderId,o.number,o.status orderStatus,o.total,i.name item,t.name shop,t.phone shopPhone,c.contact FROM disputes d JOIN orders o ON o.id=d.order_id JOIN registry_items i ON i.id=o.item_id JOIN retailers t ON t.id=o.retailer_id LEFT JOIN contributions c ON c.id=d.contribution_id ORDER BY d.status='resolved', d.created_at DESC`,
    activity: `SELECT a.id,a.action,a.target,a.created_at at,u.name FROM audit_log a JOIN users u ON u.id=a.actor_id ORDER BY a.created_at DESC LIMIT 100`,
  };
  r.get('/overview', (c) => {
    sweep(e); const now = e.clock.now(), days = 30, from = iso(e, -days * 864e5), prev = iso(e, -2 * days * 864e5);
    const paid = (a: string, b: string) => e.db.get<{ s: number; k: number }>("SELECT coalesce(sum(amount),0) s,count(*) k FROM payments WHERE status='succeeded' AND created_at>? AND created_at<=?", a, b)!;
    const cur = paid(from, iso(e)), last = paid(prev, from);
    return c.json({
      gifted: cur.s, giftedPrev: last.s, payments: cur.k, commission: n('SELECT coalesce(sum(amount),0) n FROM commission_records WHERE created_at>?', from), registries: n('SELECT count(*) n FROM registries WHERE created_at>?', from), registriesPrev: n('SELECT count(*) n FROM registries WHERE created_at>? AND created_at<=?', prev, from),
      weeks: Array.from({ length: 10 }, (_, k) => { const a = new Date(now - (10 - k) * 7 * 864e5).toISOString(), b = new Date(now - (9 - k) * 7 * 864e5).toISOString(); return { from: a, to: b, value: paid(a, b).s }; }),
      // Funnel over all registries: where guests drop out.
      funnel: { views: n('SELECT coalesce(sum(views),0) n FROM registries'), started: n('SELECT count(*) n FROM contributions'), paid: n("SELECT count(*) n FROM contributions WHERE status IN ('confirmed','refund_due','refunded')") },
      byOccasion: e.db.all("SELECT g.occasion, count(DISTINCT g.id) n, coalesce(sum(c.amount),0) value FROM registries g LEFT JOIN contributions c ON c.registry_id=g.id AND c.status='confirmed' GROUP BY 1 ORDER BY value DESC"),
      attention: { applications: n("SELECT count(*) n FROM retailers WHERE status='pending'"), refunds: n("SELECT count(*) n FROM refunds WHERE status IN ('requested','failed')"), disputes: n("SELECT count(*) n FROM disputes WHERE status='open'"), stuck: n("SELECT count(*) n FROM orders WHERE status='fully_funded' AND hold_reason IS NOT NULL"), late: n("SELECT count(*) n FROM orders WHERE status='awaiting_retailer' AND updated_at<?", iso(e, -2 * 864e5)) },
      money: reconcile(e),
    });
  });
  r.get('/list/:what', (c) => { const sql = Object.hasOwn(LIST, c.req.param('what')) ? LIST[c.req.param('what')] : null; if (!sql) throw notFound(); sweep(e); return c.json(e.db.all(sql)); });
  r.get('/retailers', (c) => c.json(e.db.all(`SELECT t.id,t.name,t.tagline,t.location,t.contact_name contact,t.phone,t.email,t.status,t.created_at at,(SELECT count(*) FROM products p WHERE p.retailer_id=t.id) products,(SELECT coalesce(sum(base),0) FROM commission_records k WHERE k.retailer_id=t.id) sales,(SELECT coalesce(sum(amount),0) FROM commission_records k WHERE k.retailer_id=t.id) commission FROM retailers t ORDER BY t.status='pending' DESC, sales DESC`).map((t) => ({ ...t, ready: payable(e, t.id).amount }))));
  r.post('/retailers/:id/status', async (c) => {
    const b = await body(c, z.object({ status: z.enum(['active', 'suspended']) })), t = e.db.get('SELECT * FROM retailers WHERE id=?', c.req.param('id')); if (!t) throw notFound('That retailer');
    e.db.run('UPDATE retailers SET status=? WHERE id=?', b.status, t.id); log(c, b.status === 'active' ? 'Approved retailer' : 'Suspended retailer', t.name);
    notifyRetailer(e, t.id, b.status === 'active' ? 'Your shop is live' : 'Your shop is paused', b.status === 'active' ? 'Your active products can now be added to registries.' : 'Contact our team for details.', '/retailer'); return c.json({ ok: true });
  });
  r.post('/retailers/:id/payout', async (c) => { const b = await body(c, z.object({ reference: text(60, 'Enter the transfer reference.') })), p = recordPayout(e, c.req.param('id'), b.reference); log(c, 'Recorded payout', `${b.reference}: ${p.amount} RWF`); return c.json(p); });
  r.post('/users/:id/status', async (c) => {
    const b = await body(c, z.object({ status: z.enum(['active', 'suspended']) })), id = c.req.param('id'); if (id === me(c).id) throw conflict('You can’t suspend your own account.');
    const u = e.db.get('SELECT name FROM users WHERE id=?', id); if (!u) throw notFound('That person');
    e.db.run('UPDATE users SET status=? WHERE id=?', b.status, id); if (b.status === 'suspended') e.db.run('DELETE FROM sessions WHERE user_id=?', id); log(c, b.status === 'active' ? 'Restored user' : 'Suspended user', u.name); return c.json({ ok: true });
  });
  r.post('/registries/:id/status', async (c) => { const b = await body(c, z.object({ status: z.enum(['active', 'blocked']) })), g = e.db.get('SELECT title FROM registries WHERE id=?', c.req.param('id')); if (!g) throw notFound('That registry'); e.db.run('UPDATE registries SET status=? WHERE id=?', b.status, c.req.param('id')); log(c, b.status === 'active' ? 'Unblocked registry' : 'Blocked registry', g.title); return c.json({ ok: true }); });
  r.post('/products/:id/status', async (c) => { const b = await body(c, z.object({ status: z.enum(['active', 'hidden']) })), p = e.db.get('SELECT name FROM products WHERE id=?', c.req.param('id')); if (!p) throw notFound('That product'); e.db.run('UPDATE products SET status=? WHERE id=?', b.status, c.req.param('id')); log(c, b.status === 'active' ? 'Showed product' : 'Hid product', p.name); return c.json({ ok: true }); });
  r.post('/orders/:id/cancel', async (c) => { const b = await body(c, z.object({ reason: text(200, 'Give a reason. The people who paid will see it.') })); const o = e.db.tx(() => { cancelOrder(e, c.req.param('id'), b.reason, 'admin'); return e.db.get('SELECT number FROM orders WHERE id=?', c.req.param('id'))!; }); log(c, 'Cancelled order', `${o.number}: ${b.reason}`); return c.json({ ok: true }); });
  r.post('/orders/:id/retry', (c) => { const o = e.db.get("SELECT * FROM orders WHERE id=? AND status='fully_funded'", c.req.param('id')); if (!o) throw conflict('This order isn’t waiting.'); e.db.tx(() => retryHeld(e, 'product_id', o.product_id)); const a = e.db.get('SELECT status,hold_reason h FROM orders WHERE id=?', o.id)!; if (a.status === 'fully_funded') throw conflict(a.h === 'stock' ? 'The shop still doesn’t have enough stock.' : 'The registry owner still hasn’t added a delivery address.'); return c.json({ ok: true }); });
  r.post('/refunds/:id', async (c) => { const s = await processRefund(e, c.req.param('id')); log(c, 'Processed refund', `${c.req.param('id')}: ${s}`); if (s === 'failed') throw conflict('The payment provider refused this refund. It’s still in the queue.'); return c.json({ status: s }); });
  r.post('/disputes/:id', async (c) => { const b = await body(c, z.object({ resolution: text(500, 'Write what was decided.'), refund: z.boolean().default(false) })); e.db.tx(() => { const d = e.db.get("SELECT * FROM disputes WHERE id=? AND status='open'", c.req.param('id')); if (!d) throw conflict('That case is already closed.'); if (b.refund) cancelOrder(e, d.order_id, b.resolution, 'admin'); e.db.run("UPDATE disputes SET status='resolved', resolution=?, resolved_at=? WHERE id=?", b.resolution, iso(e), d.id); }); log(c, b.refund ? 'Closed case with refund' : 'Closed case', b.resolution); return c.json({ ok: true }); });
  r.get('/commissions', (c) => c.json({ fallback: DEFAULT_COMMISSION_BPS, retailers: e.db.all('SELECT id,name FROM retailers ORDER BY name'), rules: e.db.all('SELECT k.id,k.retailer_id retailerId,t.name shop,k.category,k.rate_bps bps FROM commission_rules k LEFT JOIN retailers t ON t.id=k.retailer_id ORDER BY k.retailer_id IS NOT NULL, k.category IS NOT NULL, t.name'), records: e.db.all('SELECT k.id,o.number,t.name shop,k.base,k.rate_bps bps,k.amount,k.created_at at,p.reference payout FROM commission_records k JOIN orders o ON o.id=k.order_id JOIN retailers t ON t.id=k.retailer_id LEFT JOIN payouts p ON p.id=k.payout_id ORDER BY k.created_at DESC') }));
  r.post('/commissions', async (c) => { const b = await body(c, z.object({ retailerId: z.string().default(''), category: z.string().max(30).default(''), bps: z.number({ error: 'Enter a rate.' }).int().min(0, 'The rate can’t be negative.').max(5000, 'The rate can’t be above 50%.') })); e.db.tx(() => { e.db.run("DELETE FROM commission_rules WHERE ifnull(retailer_id,'')=? AND ifnull(category,'')=?", b.retailerId, b.category); e.db.run('INSERT INTO commission_rules VALUES (?,?,?,?,?)', `cr_${rid()}`, b.retailerId || null, b.category || null, b.bps, iso(e)); }); log(c, 'Set commission', `${b.bps / 100}% ${b.category || 'all categories'} ${b.retailerId || 'all shops'}`); return c.json({ ok: true }); });
  r.delete('/commissions/:id', (c) => { const k = e.db.get('SELECT * FROM commission_rules WHERE id=?', c.req.param('id')); if (!k) throw notFound('That rule'); if (!k.retailer_id && !k.category) throw conflict('The base rate can be changed but not removed.'); e.db.run('DELETE FROM commission_rules WHERE id=?', k.id); log(c, 'Removed commission rule', `${k.rate_bps / 100}%`); return c.json({ ok: true }); });
  return r;
}
