import { Hono } from 'hono';
import { z } from 'zod';
import { CONSENT_DAYS, DEFAULT_COMMISSION_BPS } from '../../shared/domain';
import { type Env, type Row, conflict, iso, notFound, rid } from '../core/env';
import { type C, type Vars, body, me, need, text } from '../core/http';
import { refundAllocation, settleOrder, trace, whereabouts } from '../services/allocations';
import { sweep } from '../services/gifting';
import { decidePayout } from '../services/goals';
import { payable, reconcile, recordPayout } from '../services/ledger';
import { cancelOrder, finishRefund, processRefund, retryHeld } from '../services/orders';
import { sha256 } from '../core/crypto';
import { notifyRetailer, tell } from '../services/notify';
export function adminRoutes(e: Env) {
  const r = new Hono<Vars>();
  r.use('*', need('admin'));
  const log = (c: C, action: string, target: string) =>
    e.db.run('INSERT INTO audit_log VALUES (?,?,?,?,?)', `al_${rid()}`, me(c).id, action, target, iso(e));
  const n = (sql: string, ...p: any[]) => e.db.get<{ n: number }>(sql, ...p)!.n;
  const LIST: Record<string, string> = {
    users: `SELECT u.id,u.name,u.email,u.phone,u.role,u.status,u.created_at at,(SELECT count(*) FROM registries g WHERE g.owner_id=u.id) registries,t.name shop FROM users u LEFT JOIN retailers t ON t.id=u.retailer_id ORDER BY u.created_at DESC`,
    registries: `SELECT g.id,g.slug,g.title,g.occasion,g.privacy,g.status,g.event_date date,g.views,g.created_at at,u.name owner,(SELECT count(*) FROM registry_items i WHERE i.registry_id=g.id AND i.status='active') items,(SELECT count(*) FROM goals l WHERE l.registry_id=g.id AND l.status<>'removed' AND l.kind<>'gift') goals,(SELECT coalesce(sum(amount),0) FROM allocations a WHERE a.registry_id=g.id AND a.status IN ('active','spent')) raised FROM registries g JOIN users u ON u.id=g.owner_id ORDER BY g.created_at DESC`,
    products: `SELECT p.id,p.name,p.category,p.price,p.stock,p.status,p.image,t.name shop,(SELECT count(*) FROM registry_items i WHERE i.product_id=p.id AND i.status='active') wanted FROM products p JOIN retailers t ON t.id=p.retailer_id ORDER BY wanted DESC,p.name`,
    orders: `SELECT o.id,o.number,o.status,o.hold_reason hold,o.total,o.updated_at at,o.created_at created,i.name item,t.name shop,g.title registry,g.slug,(SELECT coalesce(sum(amount),0) FROM allocations a WHERE a.order_id=o.id AND a.status IN ('active','spent')) raised FROM orders o JOIN registry_items i ON i.id=o.item_id JOIN retailers t ON t.id=o.retailer_id JOIN registries g ON g.id=o.registry_id ORDER BY o.updated_at DESC`,
    payments: `SELECT p.id,p.amount,p.method,p.status,p.failure,p.provider,p.provider_ref ref,p.payer_hint payer,p.created_at at,c.id contribution,c.name,c.anonymous,c.preference,c.status gift,o.number,coalesce(i.name,l.title,'Anything on the list') item,l.id IS NOT NULL AND l.kind<>'gift' goal FROM payments p JOIN contributions c ON c.id=p.contribution_id LEFT JOIN orders o ON o.id=c.order_id LEFT JOIN registry_items i ON i.id=c.item_id LEFT JOIN goals l ON l.id=c.goal_id ORDER BY p.created_at DESC`,
    refunds: `SELECT f.id,f.amount,f.reason,f.status,f.created_at at,f.completed_at done,c.name,c.reach contact,o.number,coalesce(i.name,l.title,'Anything on the list') item,p.method FROM refunds f JOIN contributions c ON c.id=f.contribution_id LEFT JOIN registry_items i ON i.id=c.item_id LEFT JOIN goals l ON l.id=c.goal_id LEFT JOIN orders o ON o.id=f.order_id JOIN payments p ON p.id=f.payment_id ORDER BY f.status='succeeded', f.created_at DESC`,
    disputes: `SELECT d.id,d.topic,d.details,d.status,d.opened_by openedBy,d.resolution,d.created_at at,o.id orderId,o.number,o.status orderStatus,d.contribution_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM allocations a JOIN orders q ON q.id=a.order_id WHERE a.contribution_id=d.contribution_id AND a.status IN ('active','spent') AND q.status IN ('awaiting_retailer','placed','dispatched','delivered')) single,CASE WHEN d.contribution_id IS NULL THEN o.total ELSE coalesce((SELECT sum(q.total) FROM orders q WHERE q.status IN ('awaiting_retailer','placed','dispatched','delivered') AND q.id IN (SELECT a.order_id FROM allocations a WHERE a.contribution_id=d.contribution_id AND a.status IN ('active','spent'))),c.amount) END total,coalesce(i.name,l.title,'Anything on the list') item,t.name shop,t.phone shopPhone,c.reach contact FROM disputes d LEFT JOIN orders o ON o.id=d.order_id LEFT JOIN registry_items i ON i.id=o.item_id LEFT JOIN goals l ON l.id=d.goal_id LEFT JOIN retailers t ON t.id=o.retailer_id LEFT JOIN contributions c ON c.id=d.contribution_id ORDER BY d.status='resolved', d.created_at DESC`,
    goals: `SELECT l.id,l.title,l.kind,l.target,l.deadline,l.visibility,l.status,l.created_at at,g.title registry,g.slug,u.name owner,(SELECT coalesce(sum(amount),0) FROM allocations a WHERE a.goal_id=l.id AND a.status IN ('active','spent')) raised,(SELECT coalesce(sum(amount),0) FROM allocations a WHERE a.goal_id=l.id AND a.status='spent') spent FROM goals l JOIN registries g ON g.id=l.registry_id JOIN users u ON u.id=g.owner_id WHERE l.kind<>'gift' ORDER BY l.created_at DESC`,
    // What owners add themselves. Nobody checked these before they went up, so this is where they can be looked over.
    requests: `SELECT i.id,i.name,i.about,i.note,i.image,i.source,i.price,i.url,i.seller,i.status,i.created_at at,g.title registry,g.slug,u.name owner,(SELECT status FROM external_claims c WHERE c.item_id=i.id AND c.status<>'released') claim,(SELECT coalesce(sum(amount),0) FROM allocations a WHERE a.goal_id=i.goal_id AND a.status IN ('active','spent')) raised FROM registry_items i JOIN registries g ON g.id=i.registry_id JOIN users u ON u.id=g.owner_id WHERE i.source<>'partner' AND i.status='active' ORDER BY i.created_at DESC`,
    goalPayments: `SELECT p.id,p.amount,p.payee,p.purpose,p.evidence,p.status,p.reference,p.note,p.created_at at,l.title goal,l.kind,(SELECT url FROM registry_items i WHERE i.goal_id=l.id) url,(SELECT seller FROM registry_items i WHERE i.goal_id=l.id) seller,l.target,l.topped,(SELECT coalesce(sum(amount),0) FROM allocations a WHERE a.goal_id=l.id AND a.status IN ('active','spent')) raised,g.title registry,g.slug,u.name owner,u.phone FROM goal_payouts p JOIN goals l ON l.id=p.goal_id JOIN registries g ON g.id=p.registry_id JOIN users u ON u.id=g.owner_id ORDER BY p.status IN ('paid','declined'), p.created_at DESC`,
    moves: `SELECT m.id,m.from_name source,m.to_name target,m.from_kind fromKind,m.to_kind toKind,m.reason,m.status,m.created_at at,g.title registry,g.slug,(SELECT coalesce(sum(moved),0) FROM reallocation_parts q WHERE q.reallocation_id=m.id) moved,(SELECT count(*) FROM reallocation_parts q WHERE q.reallocation_id=m.id AND q.decision='pre_agreed') allowed,(SELECT count(*) FROM reallocation_parts q WHERE q.reallocation_id=m.id AND q.decision='waiting') waiting,(SELECT count(*) FROM reallocation_parts q WHERE q.reallocation_id=m.id AND q.decision='agreed') agreed,(SELECT count(*) FROM reallocation_parts q WHERE q.reallocation_id=m.id AND q.decision IN ('kept','refund','no_answer')) refused FROM reallocations m JOIN registries g ON g.id=m.registry_id ORDER BY m.created_at DESC`,
    messages: `SELECT b.id,b.body,b.status,b.created_at at,b.sent_at sent,c.name,c.reach phone,c.token FROM outbox b JOIN contributions c ON c.id=b.contribution_id ORDER BY b.status='sent', b.created_at DESC LIMIT 300`,
    recoveries: `SELECT v.id,v.created_at at,v.expires_at expires,v.used_at used,u.name,u.email,u.phone,u.role,(SELECT count(*) FROM registries g WHERE g.owner_id=u.id) registries FROM recoveries v JOIN users u ON u.id=v.user_id ORDER BY v.used_at IS NOT NULL, v.created_at DESC LIMIT 200`,
    activity: `SELECT a.id,a.action,a.target,a.created_at at,u.name FROM audit_log a JOIN users u ON u.id=a.actor_id ORDER BY a.created_at DESC LIMIT 100`,
  };
  /** Gifts against goals: they earn differently, so they are never added together silently. */
  const mix = () => {
    const paid = (goal: boolean) =>
        e.db.get<{ s: number; k: number }>(
          `SELECT coalesce(sum(p.amount),0) s, count(*) k FROM payments p JOIN contributions c ON c.id=p.contribution_id WHERE p.status='succeeded' AND ${goal ? '' : 'NOT '}EXISTS (SELECT 1 FROM goals l WHERE l.id=c.goal_id AND l.kind<>'gift')`,
        )!,
      crossed = (a: string, b: string) =>
        n(
          `SELECT coalesce(sum(q.moved),0) n FROM reallocation_parts q JOIN reallocations m ON m.id=q.reallocation_id WHERE ${KIND('from')}=? AND ${KIND('to')}=?`,
          a,
          b,
        ),
      KIND = (side: string) =>
        `CASE WHEN EXISTS (SELECT 1 FROM goals l WHERE l.id=m.${side}_id AND l.kind='gift') THEN 'item' ELSE m.${side}_kind END`;
    const pref = (p: string) =>
      n(
        "SELECT count(*) n FROM contributions WHERE preference=? AND status IN ('confirmed','refund_due','refunded')",
        p,
      );
    return {
      gifts: paid(false),
      goals: paid(true),
      goalCount: n("SELECT count(*) n FROM goals WHERE status<>'removed' AND kind<>'gift'"),
      reached: n("SELECT count(*) n FROM goals WHERE reached_at IS NOT NULL AND kind<>'gift'"),
      withGoals: n(
        "SELECT count(DISTINCT registry_id) n FROM goals WHERE status<>'removed' AND kind<>'gift'",
      ),
      registries: n('SELECT count(*) n FROM registries'),
      flexible: pref('flexible'),
      specific: pref('specific'),
      moved: n('SELECT coalesce(sum(moved),0) n FROM reallocation_parts'),
      giftToGoal: crossed('item', 'goal'),
      goalToGift: crossed('goal', 'item'),
      asked: n(
        "SELECT count(*) n FROM reallocation_parts WHERE decision NOT IN ('pre_agreed','withdrawn','void')",
      ),
      agreed: n("SELECT count(*) n FROM reallocation_parts WHERE decision='agreed'"),
    };
  };
  r.get('/overview', (c) => {
    sweep(e);
    const now = e.clock.now(),
      days = 30,
      from = iso(e, -days * 864e5),
      prev = iso(e, -2 * days * 864e5);
    const paid = (a: string, b: string) =>
      e.db.get<{ s: number; k: number }>(
        "SELECT coalesce(sum(amount),0) s,count(*) k FROM payments WHERE status='succeeded' AND created_at>? AND created_at<=?",
        a,
        b,
      )!;
    const cur = paid(from, iso(e)),
      last = paid(prev, from);
    return c.json({
      gifted: cur.s,
      giftedPrev: last.s,
      payments: cur.k,
      commission: n('SELECT coalesce(sum(amount),0) n FROM commission_records WHERE created_at>?', from),
      registries: n('SELECT count(*) n FROM registries WHERE created_at>?', from),
      registriesPrev: n('SELECT count(*) n FROM registries WHERE created_at>? AND created_at<=?', prev, from),
      weeks: Array.from({ length: 10 }, (_, k) => {
        const a = new Date(now - (10 - k) * 7 * 864e5).toISOString(),
          b = new Date(now - (9 - k) * 7 * 864e5).toISOString();
        return { from: a, to: b, value: paid(a, b).s };
      }),
      // Funnel over all registries: where guests drop out.
      funnel: {
        views: n('SELECT coalesce(sum(views),0) n FROM registries'),
        started: n('SELECT count(*) n FROM contributions'),
        paid: n("SELECT count(*) n FROM contributions WHERE status IN ('confirmed','refund_due','refunded')"),
      },
      byOccasion: e.db.all(
        "SELECT g.occasion, count(DISTINCT g.id) n, coalesce(sum(c.amount),0) value FROM registries g LEFT JOIN allocations c ON c.registry_id=g.id AND c.status IN ('active','spent') GROUP BY 1 ORDER BY value DESC",
      ),
      kinds: mix(),
      attention: {
        recoveries: n('SELECT count(*) n FROM recoveries WHERE token_hash IS NULL'),
        applications: n("SELECT count(*) n FROM retailers WHERE status='pending'"),
        refunds: n("SELECT count(*) n FROM refunds WHERE status IN ('requested','failed')"),
        disputes: n("SELECT count(*) n FROM disputes WHERE status='open'"),
        goalPayments: n("SELECT count(*) n FROM goal_payouts WHERE status IN ('requested','approved')"),
        messages: n("SELECT count(*) n FROM outbox WHERE status='waiting'"),
        stuck: n("SELECT count(*) n FROM orders WHERE status='fully_funded' AND hold_reason IS NOT NULL"),
        late: n(
          "SELECT count(*) n FROM orders WHERE status='awaiting_retailer' AND updated_at<?",
          iso(e, -2 * 864e5),
        ),
      },
      money: reconcile(e),
    });
  });
  r.get('/list/:what', (c) => {
    const sql = Object.hasOwn(LIST, c.req.param('what')) ? LIST[c.req.param('what')] : null;
    if (!sql) throw notFound();
    sweep(e);
    return c.json(e.db.all(sql));
  });
  r.get('/retailers', (c) =>
    c.json(
      e.db
        .all(
          `SELECT t.id,t.name,t.tagline,t.location,t.contact_name contact,t.phone,t.email,t.status,t.created_at at,(SELECT count(*) FROM products p WHERE p.retailer_id=t.id) products,(SELECT coalesce(sum(base),0) FROM commission_records k WHERE k.retailer_id=t.id) sales,(SELECT coalesce(sum(amount),0) FROM commission_records k WHERE k.retailer_id=t.id) commission FROM retailers t ORDER BY t.status='pending' DESC, sales DESC`,
        )
        .map((t) => ({ ...t, ready: payable(e, t.id).amount })),
    ),
  );
  r.post('/retailers/:id/status', async (c) => {
    const b = await body(c, z.object({ status: z.enum(['active', 'suspended']) })),
      t = e.db.get('SELECT * FROM retailers WHERE id=?', c.req.param('id'));
    if (!t) throw notFound('That retailer');
    e.db.run('UPDATE retailers SET status=? WHERE id=?', b.status, t.id);
    log(c, b.status === 'active' ? 'Approved retailer' : 'Suspended retailer', t.name);
    notifyRetailer(
      e,
      t.id,
      b.status === 'active' ? 'Your shop is live' : 'Your shop is paused',
      b.status === 'active'
        ? 'Your active products can now be added to registries.'
        : 'Contact our team for details.',
      '/retailer',
    );
    return c.json({ ok: true });
  });
  r.post('/retailers/:id/payout', async (c) => {
    const b = await body(c, z.object({ reference: text(60, 'Enter the transfer reference.') })),
      p = recordPayout(e, c.req.param('id'), b.reference);
    log(c, 'Recorded payout', `${b.reference}: ${p.amount} RWF`);
    return c.json(p);
  });
  r.post('/users/:id/status', async (c) => {
    const b = await body(c, z.object({ status: z.enum(['active', 'suspended']) })),
      id = c.req.param('id');
    if (id === me(c).id) throw conflict('You can’t suspend your own account.');
    const u = e.db.get('SELECT name FROM users WHERE id=?', id);
    if (!u) throw notFound('That person');
    e.db.run('UPDATE users SET status=? WHERE id=?', b.status, id);
    if (b.status === 'suspended') e.db.run('DELETE FROM sessions WHERE user_id=?', id);
    log(c, b.status === 'active' ? 'Restored user' : 'Suspended user', u.name);
    return c.json({ ok: true });
  });
  r.post('/registries/:id/status', async (c) => {
    const b = await body(c, z.object({ status: z.enum(['active', 'blocked']) })),
      g = e.db.get('SELECT title FROM registries WHERE id=?', c.req.param('id'));
    if (!g) throw notFound('That registry');
    e.db.run('UPDATE registries SET status=? WHERE id=?', b.status, c.req.param('id'));
    if (b.status === 'active') e.db.tx(() => retryHeld(e, 'registry_id', c.req.param('id')));
    log(c, b.status === 'active' ? 'Unblocked registry' : 'Blocked registry', g.title);
    return c.json({ ok: true });
  });
  r.post('/products/:id/status', async (c) => {
    const b = await body(c, z.object({ status: z.enum(['active', 'hidden']) })),
      p = e.db.get('SELECT name FROM products WHERE id=?', c.req.param('id'));
    if (!p) throw notFound('That product');
    e.db.run('UPDATE products SET status=? WHERE id=?', b.status, c.req.param('id'));
    log(c, b.status === 'active' ? 'Showed product' : 'Hid product', p.name);
    return c.json({ ok: true });
  });
  r.post('/orders/:id/cancel', async (c) => {
    const b = await body(
      c,
      z.object({ reason: text(200, 'Give a reason. The people who paid will see it.') }),
    );
    const o = e.db.tx(() => {
      cancelOrder(e, c.req.param('id'), b.reason, 'admin');
      return e.db.get('SELECT number FROM orders WHERE id=?', c.req.param('id'))!;
    });
    log(c, 'Cancelled order', `${o.number}: ${b.reason}`);
    return c.json({ ok: true });
  });
  r.post('/orders/:id/retry', (c) => {
    const o = e.db.get("SELECT * FROM orders WHERE id=? AND status='fully_funded'", c.req.param('id'));
    if (!o) throw conflict('This order isn’t waiting.');
    e.db.tx(() => retryHeld(e, 'product_id', o.product_id));
    const a = e.db.get('SELECT status,hold_reason h FROM orders WHERE id=?', o.id)!;
    if (a.status === 'fully_funded')
      throw conflict(
        a.h === 'stock'
          ? 'The shop still doesn’t have enough stock.'
          : 'The registry owner still hasn’t added a delivery address.',
      );
    return c.json({ ok: true });
  });
  r.post('/refunds/:id', async (c) => {
    const s = await processRefund(e, c.req.param('id'));
    log(c, 'Processed refund', `${c.req.param('id')}: ${s}`);
    if (s === 'failed') throw conflict('The payment provider refused this refund. It’s still in the queue.');
    return c.json({ status: s });
  });
  /** For a refund the provider said it was working on, once someone has checked with them. */
  r.post('/refunds/:id/finish', async (c) => {
    const b = await body(c, z.object({ sent: z.boolean() })),
      id = c.req.param('id');
    if (!e.db.get("SELECT 1 FROM refunds WHERE id=? AND status='processing'", id))
      throw conflict('That refund isn’t waiting on the provider.');
    finishRefund(e, id, b.sent ? 'succeeded' : 'failed');
    log(c, b.sent ? 'Confirmed refund' : 'Refund didn’t go through', id);
    return c.json({ ok: true });
  });
  /** While money is still gathering, one person's problem is theirs alone: they're refunded and nobody else is affected. */
  const refundPerson = (id: string, why: string, already = false) => {
    const parts = e.db.all(
      "SELECT * FROM allocations WHERE contribution_id=? AND status='active' AND payout_id IS NULL AND (kind<>'item' OR order_id IN (SELECT id FROM orders WHERE status IN ('awaiting_contributions','fully_funded')))",
      id,
    );
    if (!parts.length && !already)
      throw conflict(
        'This money has already been used or promised to a payee, so it can’t be refunded here.',
      );
    for (const a of parts) refundAllocation(e, a, why);
    for (const o of new Set(parts.map((a) => a.order_id).filter(Boolean)))
      settleOrder(e, o, 'Everyone who gave was refunded');
    if (parts.length) tell(e, id, 'You’re being refunded', why, true);
  };
  /** The person who complained is refunded wherever their money is now, which may not be where they gave it. Only an order a shop already has is cancelled whole. */
  const refundCase = (d: Row, why: string) => {
    if (!d.contribution_id) return void cancelOrder(e, d.order_id, why, 'admin');
    const orders = e.db.all(
      "SELECT DISTINCT o.id FROM allocations a JOIN orders o ON o.id=a.order_id WHERE a.contribution_id=? AND a.status IN ('active','spent') AND o.status IN ('awaiting_retailer','placed','dispatched','delivered')",
      d.contribution_id,
    );
    for (const o of orders) cancelOrder(e, o.id, why, 'admin');
    refundPerson(d.contribution_id, why, orders.length > 0);
  };
  /** Everything that has happened to one contribution, for answering "where is my money?" */
  r.get('/contributions/:id', (c) =>
    c.json({ history: trace(e, c.req.param('id')), where: whereabouts(e, c.req.param('id')) }),
  );
  r.post('/goal-payments/:id', async (c) => {
    const b = await body(
        c,
        z.object({ step: z.enum(['approve', 'decline', 'paid']), text: text(200).default('') }),
      ),
      p = decidePayout(e, c.req.param('id'), b.step, b.text);
    log(
      c,
      { approve: 'Approved goal payment', decline: 'Declined goal payment', paid: 'Recorded goal payment' }[
        b.step
      ],
      `${p.payee}, ${p.amount} RWF${b.text ? `: ${b.text}` : ''}`,
    );
    return c.json({ ok: true });
  });
  /** Someone can't sign in. The link goes only to the phone or email already on the account, which is what shows it's theirs. */
  r.post('/recoveries/:id', async (c) => {
    const v = e.db.get(
      'SELECT v.*, u.name, u.role FROM recoveries v JOIN users u ON u.id=v.user_id WHERE v.id=?',
      c.req.param('id'),
    );
    if (!v) throw notFound('That request');
    if (v.used_at) throw conflict('They’ve already set a new password.');
    if (v.role === 'admin') throw conflict('Administrator accounts can’t be recovered from here.');
    const token = rid(40);
    e.db.run(
      'UPDATE recoveries SET token_hash=?, expires_at=? WHERE id=?',
      await sha256(token),
      iso(e, 864e5),
      v.id,
    );
    log(c, 'Made a sign-in link', v.name);
    return c.json({ path: `/reset/${token}` });
  });
  r.post('/messages/:id/sent', (c) => {
    if (
      !e.db.run(
        "UPDATE outbox SET status='sent', sent_at=? WHERE id=? AND status='waiting'",
        iso(e),
        c.req.param('id'),
      )
    )
      throw conflict('That message was already marked as sent.');
    // Someone who has only now been asked gets the full time to answer.
    e.db.run(
      "UPDATE reallocations SET closes_at=max(closes_at,?) WHERE status='asking' AND id IN (SELECT q.reallocation_id FROM reallocation_parts q JOIN outbox b ON b.contribution_id=q.contribution_id WHERE b.id=? AND q.decision='waiting')",
      iso(e, CONSENT_DAYS * 864e5),
      c.req.param('id'),
    );
    return c.json({ ok: true });
  });
  r.post('/disputes/:id', async (c) => {
    const b = await body(
      c,
      z.object({ resolution: text(500, 'Write what was decided.'), refund: z.boolean().default(false) }),
    );
    e.db.tx(() => {
      const d = e.db.get("SELECT * FROM disputes WHERE id=? AND status='open'", c.req.param('id'));
      if (!d) throw conflict('That case is already closed.');
      if (b.refund) refundCase(d, b.resolution);
      e.db.run(
        "UPDATE disputes SET status='resolved', resolution=?, resolved_at=? WHERE id=?",
        b.resolution,
        iso(e),
        d.id,
      );
    });
    log(c, b.refund ? 'Closed case with refund' : 'Closed case', b.resolution);
    return c.json({ ok: true });
  });
  r.get('/commissions', (c) =>
    c.json({
      fallback: DEFAULT_COMMISSION_BPS,
      retailers: e.db.all('SELECT id,name FROM retailers ORDER BY name'),
      rules: e.db.all(
        'SELECT k.id,k.retailer_id retailerId,t.name shop,k.category,k.rate_bps bps FROM commission_rules k LEFT JOIN retailers t ON t.id=k.retailer_id ORDER BY k.retailer_id IS NOT NULL, k.category IS NOT NULL, t.name',
      ),
      records: e.db.all(
        'SELECT k.id,o.number,t.name shop,k.base,k.rate_bps bps,k.amount,k.created_at at,p.reference payout FROM commission_records k JOIN orders o ON o.id=k.order_id JOIN retailers t ON t.id=k.retailer_id LEFT JOIN payouts p ON p.id=k.payout_id ORDER BY k.created_at DESC',
      ),
    }),
  );
  r.post('/commissions', async (c) => {
    const b = await body(
      c,
      z.object({
        retailerId: z.string().default(''),
        category: z.string().max(30).default(''),
        bps: z
          .number({ error: 'Enter a rate.' })
          .int()
          .min(0, 'The rate can’t be negative.')
          .max(5000, 'The rate can’t be above 50%.'),
      }),
    );
    e.db.tx(() => {
      e.db.run(
        "DELETE FROM commission_rules WHERE ifnull(retailer_id,'')=? AND ifnull(category,'')=?",
        b.retailerId,
        b.category,
      );
      e.db.run(
        'INSERT INTO commission_rules VALUES (?,?,?,?,?)',
        `cr_${rid()}`,
        b.retailerId || null,
        b.category || null,
        b.bps,
        iso(e),
      );
    });
    log(
      c,
      'Set commission',
      `${b.bps / 100}% ${b.category || 'all categories'} ${b.retailerId || 'all shops'}`,
    );
    return c.json({ ok: true });
  });
  r.delete('/commissions/:id', (c) => {
    const k = e.db.get('SELECT * FROM commission_rules WHERE id=?', c.req.param('id'));
    if (!k) throw notFound('That rule');
    if (!k.retailer_id && !k.category) throw conflict('The base rate can be changed but not removed.');
    e.db.run('DELETE FROM commission_rules WHERE id=?', k.id);
    log(c, 'Removed commission rule', `${k.rate_bps / 100}%`);
    return c.json({ ok: true });
  });
  return r;
}
