import { Hono } from 'hono';
import { z } from 'zod';
import { PAY_METHODS } from '../../shared/domain';
import { AppError, type Env, conflict, iso, notFound, rid } from '../core/env';
import { type C, type Vars, body, limit, misses, normalPhone, phoneOpt, text } from '../core/http';
import { safeEqual } from '../core/crypto';
import { LIVE, answer, openQuestion, trace, whereabouts } from '../services/allocations';
import {
  applyPaymentEvent,
  cancelPending,
  startAnyGift,
  startGift,
  startGoalGift,
  sweep,
} from '../services/gifting';
import { goalUpdates, goalView } from '../services/goals';
import { claimGift, releaseClaim } from '../services/claims';
import { decideBy } from '../services/deadline';
import { SandboxProvider } from '../services/payment-provider';
import { guestView } from '../services/registries';
import { notify, notifyAdmins } from '../services/notify';

const PRODUCT = `SELECT p.id,p.name,p.description,p.category,p.price,p.stock,p.image,t.name seller,t.location,t.delivery_note deliveryNote FROM products p JOIN retailers t ON t.id=p.retailer_id WHERE p.status='active' AND t.status='active'`;
export function publicRoutes(e: Env) {
  const r = new Hono<Vars>();
  r.get('/products', (c) => {
    const q = c.req.query('q')?.trim().slice(0, 60) ?? '',
      cat = c.req.query('category') ?? '',
      max = Number(c.req.query('max')) || 0;
    const sort =
      { low: 'p.price', high: 'p.price DESC', new: 'p.created_at DESC' }[c.req.query('sort') ?? ''] ??
      'wanted DESC, p.name';
    const like = `%${q.replace(/[%_\\]/g, '\\$&')}%`;
    return c.json(
      e.db.all(
        `${PRODUCT.replace('SELECT', "SELECT (SELECT count(*) FROM registry_items i WHERE i.product_id=p.id AND i.status='active') wanted,")}
      AND (?1='' OR p.name LIKE ?2 ESCAPE '\\' OR p.description LIKE ?2 ESCAPE '\\' OR t.name LIKE ?2 ESCAPE '\\') AND (?3='' OR p.category=?3) AND (?4=0 OR p.price<=?4) ORDER BY ${sort} LIMIT 200`,
        q,
        like,
        cat,
        max,
      ),
    );
  });
  r.get('/products/:id', (c) => {
    const p = e.db.get(`${PRODUCT} AND p.id=?`, c.req.param('id'));
    if (!p) throw notFound('That gift');
    return c.json(p);
  });

  r.get('/registries/search', limit(e, 'search', 240, 60_000), (c) => {
    const q = c.req.query('q')?.trim().slice(0, 60) ?? '';
    const like = `%${q.replace(/[%_\\]/g, '\\$&')}%`;
    return c.json(
      q.length === 1
        ? []
        : e.db.all(
            "SELECT slug,title,hosts,occasion,event_date eventDate,cover,cover_pos coverPos FROM registries WHERE privacy='public' AND status='active' AND (title LIKE ?1 ESCAPE '\\' OR hosts LIKE ?1 ESCAPE '\\') ORDER BY created_at DESC LIMIT 24",
            like,
          ),
    );
  });
  /** Private registries answer with the bare minimum until the right code is sent. */
  const guesses = misses('code', 40, 10 * 60_000);
  const open = (c: C) => {
    const g = e.db.get('SELECT * FROM registries WHERE slug=?', c.req.param('slug') ?? '');
    if (!g || g.status === 'blocked') throw notFound('That registry');
    if (g.privacy === 'private' && c.get('user')?.id !== g.owner_id) {
      const code = (c.req.header('x-registry-code') ?? '').trim().toUpperCase();
      const who = `${g.id}:${c.get('clientKey')}`;
      if (code) guesses.check(who);
      const right = safeEqual(code, g.access_code);
      if (code && !right) guesses.add(who);
      if (!right)
        throw new AppError(
          403,
          code ? 'wrong_code' : 'code_required',
          code
            ? 'That code doesn’t match. Check the message you were sent.'
            : `${g.hosts} set this registry to private.`,
        );
    }
    return g;
  };
  r.get('/r/:slug', limit(e, 'registry', 600, 60_000), (c) => {
    const g = open(c);
    return c.json({
      ...guestView(e, g),
      mine: c.get('user')?.id === g.owner_id,
      id: c.get('user')?.id === g.owner_id ? g.id : undefined,
    });
  });
  r.post('/r/:slug/seen', (c) => {
    const g = open(c);
    if (c.get('user')?.id !== g.owner_id) e.db.run('UPDATE registries SET views=views+1 WHERE id=?', g.id);
    return c.json({ ok: true });
  });
  r.post('/r/:slug/shared', (c) => {
    e.db.run('UPDATE registries SET shares=shares+1 WHERE id=?', open(c).id);
    return c.json({ ok: true });
  });

  const gift = z
    .object({
      amount: z.number().int('Use whole francs.').positive('Enter an amount.').optional(),
      expect: z.number().int().optional(),
      qty: z.number().int().min(1).max(50).default(1),
      name: text(80, 'Tell them who it’s from.'),
      contact: phoneOpt.default(''),
      anonymous: z.boolean().default(false),
      message: text(400).default(''),
      reach: phoneOpt.default(''),
      preference: z.enum(['flexible', 'specific'], { error: 'Choose what should happen if plans change.' }),
      method: z.enum(PAY_METHODS.map((m) => m.id) as [string, ...string[]]),
      phone: z.string().trim().default(''),
    })
    .superRefine((v, ctx) => {
      if (v.method === 'card') return;
      const p = normalPhone(v.phone),
        ok = v.method === 'momo' ? /^\+2507[89]/ : /^\+2507[23]/;
      if (!p || !ok.test(p))
        ctx.addIssue({
          code: 'custom',
          path: ['phone'],
          message:
            v.method === 'momo'
              ? 'Enter an MTN number starting 078 or 079.'
              : 'Enter an Airtel number starting 072 or 073.',
        });
    });
  // Leaving the choice to them is the answer to "what if plans change?", so it isn't asked.
  const any = z.preprocess((v) => (v && typeof v === 'object' ? { ...v, preference: 'flexible' } : v), gift);
  const input = (c: C, b: z.output<typeof gift>) => {
    const phone = normalPhone(b.phone) ?? '';
    return {
      ...b,
      phone,
      reach: phone || b.reach || b.contact,
      contact: b.anonymous ? '' : b.contact,
      userId: c.get('user')?.id ?? null,
    };
  };
  r.post('/r/:slug/items/:id/gift', limit(e, 'gift', 120, 60_000), async (c) => {
    const g = open(c),
      b = await body(c, gift);
    return c.json(await startGift(e, g, c.req.param('id'), input(c, b)), 201);
  });
  r.post('/r/:slug/any/give', limit(e, 'gift', 120, 60_000), async (c) => {
    const g = open(c),
      b = await body(c, any);
    return c.json(await startAnyGift(e, g, input(c, b)), 201);
  });
  // The pot behind a gift is given to through the gift, so it has no page or checkout of its own.
  const shown = (v: ReturnType<typeof goalView>) => {
    if (v.kind === 'gift') throw notFound('That goal');
    return v;
  };
  /** A goal's own page. Private goals aren't listed anywhere, so knowing the address is what lets someone in. */
  r.get('/r/:slug/goals/:id', limit(e, 'registry', 600, 60_000), (c) => {
    const g = open(c);
    sweep(e);
    const v = shown(goalView(e, g.id, c.req.param('id'))),
      avatar = e.db.get('SELECT photo FROM users WHERE id=?', g.owner_id)!.photo;
    return c.json({
      goal: v,
      updates: goalUpdates(e, v.id),
      registry: {
        slug: g.slug,
        title: g.title,
        hosts: g.hosts,
        status: g.status,
        privacy: g.privacy,
        avatar,
      },
      mine: c.get('user')?.id === g.owner_id,
      id: c.get('user')?.id === g.owner_id ? g.id : undefined,
      wishes: e.db
        .all(
          "SELECT name, anonymous, message, confirmed_at at FROM contributions WHERE goal_id=? AND status='confirmed' AND message<>'' ORDER BY confirmed_at DESC LIMIT 40",
          v.id,
        )
        .map((w) => ({ name: w.anonymous ? null : w.name, message: w.message, at: w.at })),
    });
  });
  r.post('/r/:slug/goals/:id/give', limit(e, 'gift', 120, 60_000), async (c) => {
    const g = open(c),
      b = await body(c, gift);
    shown(goalView(e, g.id, c.req.param('id')));
    return c.json(await startGoalGift(e, g, c.req.param('id'), input(c, b)), 201);
  });

  // Gifts no partner shop sells: guests buy them themselves, so all we can do is stop two people buying the same thing.
  r.post('/r/:slug/items/:id/claim', limit(e, 'claim', 30, 60_000), async (c) => {
    const g = open(c),
      b = await body(
        c,
        z.object({
          name: text(80, 'Tell them who it’s from.'),
          contact: phoneOpt.refine((v) => v !== '', 'We need a number, in case you forget or plans change.'),
          anonymous: z.boolean().default(false),
          message: text(400).default(''),
          qty: z.number().int().min(1).max(50).default(1),
        }),
      );
    return c.json({ token: claimGift(e, g, c.req.param('id'), b) }, 201);
  });
  const claim = (t: string) => {
    const x = e.db.get(
      'SELECT c.*, i.name item, i.image, i.image_pos, i.url, i.seller, i.price, i.qty, i.about, i.note, i.source, r.handover, r.slug, r.title, r.hosts, r.owner_id FROM external_claims c JOIN registry_items i ON i.id=c.item_id JOIN registries r ON r.id=c.registry_id WHERE c.token=?',
      t,
    );
    if (!x) throw notFound('That reservation');
    return x;
  };
  r.get('/claims/:token', (c) => {
    const x = claim(c.req.param('token'));
    return c.json({
      item: x.item,
      image: x.image,
      imagePos: x.image_pos,
      url: x.url,
      qty: x.qty,
      about: x.about,
      note: x.note,
      source: x.source,
      handover: x.status === 'released' ? '' : x.handover,
      seller: x.seller,
      price: x.price,
      slug: x.slug,
      title: x.title,
      hosts: x.hosts,
      status: x.status,
      name: x.name,
    });
  });
  r.post('/claims/:token', async (c) => {
    const x = claim(c.req.param('token')),
      b = await body(c, z.object({ status: z.enum(['bought', 'released']) }));
    if (x.status !== 'reserved') throw conflict('This reservation has already been updated.');
    if (b.status === 'released') releaseClaim(e, x.id);
    else e.db.run("UPDATE external_claims SET status='bought' WHERE id=?", x.id);
    if (b.status === 'bought')
      notify(
        e,
        x.owner_id,
        `${x.anonymous ? 'Someone' : x.name} bought ${x.item}`,
        x.seller ? `From ${x.seller}` : 'They’ll get it to you',
        `/me/r/${x.registry_id}?tab=thanks`,
      );
    return c.json({ ok: true });
  });

  // Receipts: the token is the credential, so guests can follow their gift without an account.
  const receipt = (t: string) => {
    sweep(e);
    const x = e.db.get(
      `SELECT c.*, coalesce(i.name,l.title,'Anything on the list') item, coalesce(i.image,l.image,r.cover) image, o.number, o.status o_status, o.total, o.is_group, o.qty, o.hold_reason, r.slug, r.title, r.hosts, r.shortfall, rt.name seller, rt.delivery_note, p.method, p.status p_status, p.failure, p.provider_ref, p.payer_hint
      FROM contributions c LEFT JOIN registry_items i ON i.id=c.item_id LEFT JOIN goals l ON l.id=c.goal_id LEFT JOIN orders o ON o.id=c.order_id JOIN registries r ON r.id=c.registry_id LEFT JOIN retailers rt ON rt.id=o.retailer_id JOIN payments p ON p.contribution_id=c.id WHERE c.token=?`,
      t,
    );
    if (!x) throw notFound('That receipt');
    return x;
  };
  r.get('/receipts/:token', (c) => {
    const x = receipt(c.req.param('token')),
      g = x.goal_id
        ? e.db.get(
            'SELECT l.target, l.topped, l.status, l.kind, i.id item, i.seller FROM goals l LEFT JOIN registry_items i ON i.goal_id=l.id WHERE l.id=?',
            x.goal_id,
          )
        : null,
      where = whereabouts(e, x.id);
    const raised = e.db.get<{ s: number }>(
      `SELECT coalesce(sum(amount),0) s FROM allocations WHERE ${g ? 'goal_id' : 'order_id'}=? AND status IN ${LIVE}`,
      g ? x.goal_id : x.order_id,
    )!.s;
    const due =
      x.status === 'confirmed' &&
      !g?.topped &&
      raised < (g ? g.target : x.total) &&
      (g ? g.kind === 'gift' : x.o_status === 'awaiting_contributions')
        ? decideBy(e, g ? 'goal' : 'order', g ? x.goal_id : x.order_id)
        : null;
    const refunds = e.db.all(
      'SELECT status, reason, amount, completed_at FROM refunds WHERE contribution_id=? ORDER BY created_at',
      x.id,
    );
    const dispute = e.db.get(
      'SELECT topic, status, resolution FROM disputes WHERE contribution_id=? ORDER BY created_at DESC',
      x.id,
    );
    return c.json({
      any: !x.goal_id && !x.item_id,
      item: x.item,
      itemId: x.item_id ?? g?.item ?? null,
      topped: g?.topped ?? 0,
      decideBy: due,
      goalId: x.goal_id,
      custom: g?.kind === 'gift',
      image: x.image,
      amount: x.amount,
      qty: x.qty ?? 1,
      total: g ? g.target : x.total,
      raised,
      group: g ? true : !!x.is_group,
      preference: x.preference,
      status: x.status,
      orderNumber: x.number,
      orderStatus: x.o_status,
      holdReason: x.hold_reason,
      holdUntil: x.hold_until,
      slug: x.slug,
      title: x.title,
      hosts: x.hosts,
      shortfall: x.shortfall,
      seller: x.seller,
      deliveryNote: x.delivery_note,
      payment: {
        method: x.method,
        status: x.p_status,
        failure: x.failure,
        payer: x.payer_hint,
        resume: x.p_status === 'pending' && e.payments.test ? `/sandbox/${x.provider_ref}` : null,
      },
      name: x.name,
      anonymous: !!x.anonymous,
      message: x.message,
      at: x.confirmed_at ?? x.created_at,
      refunds,
      dispute: dispute ?? null,
      where,
      elsewhere:
        (x.goal_id || x.item_id) &&
        where.some((w) => (x.goal_id ? w.goalId !== x.goal_id : w.itemId !== x.item_id)),
      question: openQuestion(e, x.id) ?? null,
      history: trace(e, x.id),
      notices: e.db.all(
        'SELECT title, body, created_at at FROM notices WHERE contribution_id=? ORDER BY created_at DESC, rowid DESC LIMIT 12',
        x.id,
      ),
      events: x.order_id
        ? e.db.all(
            'SELECT status, note, created_at at FROM order_events WHERE order_id=? ORDER BY created_at, rowid',
            x.order_id,
          )
        : [],
      payouts: x.goal_id
        ? e.db.all(
            "SELECT payee, purpose, amount, paid_at at FROM goal_payouts WHERE goal_id=? AND status='paid' ORDER BY paid_at",
            x.goal_id,
          )
        : [],
    });
  });
  r.post('/receipts/:token/cancel', limit(e, 'answer', 60, 60_000), (c) => {
    cancelPending(e, c.req.param('token'));
    return c.json({ ok: true });
  });
  /** The giver's answer to a proposed change. Their receipt link is what proves it's them. */
  r.post('/receipts/:token/answer', limit(e, 'answer', 10, 60_000), async (c) => {
    const x = receipt(c.req.param('token')),
      b = await body(
        c,
        z.object({ question: z.string().max(40), choice: z.enum(['agree', 'keep', 'refund']) }),
      );
    return c.json(answer(e, x.id, b.question, b.choice));
  });
  /** Gifts someone has given: those made while signed in, plus any receipts kept on this device. */
  r.post('/given', limit(e, 'given', 300, 60_000), async (c) => {
    const b = await body(
        c,
        z.object({
          tokens: z.array(z.string().max(40)).max(60).default([]),
          claims: z.array(z.string().max(40)).max(60).default([]),
        }),
      ),
      u = c.get('user');
    sweep(e);
    // Payments nobody finished matter most to the person who started one: it's their own hold that makes the gift look taken.
    const pending = e.db
      .all(
        "SELECT c.token, c.amount, c.hold_until holdUntil, coalesce(i.name,l.title,'Anything on the list') item, coalesce(i.id,(SELECT id FROM registry_items WHERE goal_id=l.id),l.id,'any') itemId, r.slug, r.title, p.provider_ref ref FROM contributions c LEFT JOIN registry_items i ON i.id=c.item_id LEFT JOIN goals l ON l.id=c.goal_id JOIN registries r ON r.id=c.registry_id JOIN payments p ON p.contribution_id=c.id WHERE c.token IN (SELECT value FROM json_each(?)) AND c.status='pending' ORDER BY c.created_at DESC",
        JSON.stringify(b.tokens),
      )
      .map(({ ref, ...x }) => ({ ...x, resume: e.payments.test && ref ? `/sandbox/${ref}` : null }));
    const reserved = e.db.all(
      "SELECT c.token, c.status, c.created_at at, i.id itemId, i.name item, i.image, i.image_pos imagePos, i.seller, r.slug, r.title, r.hosts FROM external_claims c JOIN registry_items i ON i.id=c.item_id JOIN registries r ON r.id=c.registry_id WHERE c.token IN (SELECT value FROM json_each(?)) AND c.status<>'released' ORDER BY c.status DESC, c.created_at DESC",
      JSON.stringify(b.claims),
    );
    return c.json({
      pending,
      reserved,
      gifts: e.db
        .all(
          `SELECT c.id, c.token, c.amount, c.status, c.preference, coalesce(c.confirmed_at,c.created_at) at, coalesce(i.name,l.title,'Anything on the list') item, coalesce(i.image,l.image,r.cover) image, r.title, r.hosts, r.slug FROM contributions c LEFT JOIN registry_items i ON i.id=c.item_id LEFT JOIN goals l ON l.id=c.goal_id JOIN registries r ON r.id=c.registry_id
      WHERE (c.token IN (SELECT value FROM json_each(?)) OR c.user_id=?) AND c.status IN ('confirmed','refund_due','refunded') ORDER BY at DESC`,
          JSON.stringify(b.tokens),
          u?.id ?? '',
        )
        .map(({ id, ...x }) => ({
          ...x,
          question: !!openQuestion(e, id),
          now: whereabouts(e, id).map((w) => w.name),
        })),
    });
  });
  r.post('/receipts/:token/problem', limit(e, 'problem', 6, 60_000), async (c) => {
    const x = receipt(c.req.param('token')),
      b = await body(
        c,
        z.object({
          topic: text(60, 'Choose what went wrong.'),
          details: text(1000, 'Tell us what happened.'),
        }),
      );
    if (!['confirmed', 'refund_due'].includes(x.status))
      throw conflict('There’s no completed payment to report a problem with.');
    if (e.db.get("SELECT 1 FROM disputes WHERE contribution_id=? AND status='open'", x.id))
      throw conflict('We already have your report and are looking into it.');
    e.db.run(
      'INSERT INTO disputes (id,order_id,goal_id,contribution_id,opened_by,topic,details,created_at) VALUES (?,?,?,?,?,?,?,?)',
      `ds_${rid()}`,
      x.order_id,
      x.goal_id,
      x.id,
      `Guest: ${x.name}`,
      b.topic,
      b.details,
      iso(e),
    );
    notifyAdmins(e, `Problem reported on ${x.number ?? x.item}`, b.topic, '/admin/disputes');
    return c.json({ ok: true }, 201);
  });

  r.post('/webhooks/payments/:provider', async (c) => {
    if (c.req.param('provider') !== e.payments.id) throw notFound('That provider');
    let ev;
    try {
      ev = await e.payments.parseWebhook(await c.req.text(), (n) => c.req.header(n));
    } catch {
      throw new AppError(401, 'bad_signature', 'Signature check failed.');
    }
    applyPaymentEvent(e, ev);
    return c.json({ ok: true });
  });
  if (e.payments instanceof SandboxProvider) {
    const sb = e.payments;
    const pay = (ref: string) => {
      sweep(e);
      const p = e.db.get(
        "SELECT p.*, c.token, c.name, coalesce(i.name,l.title,'Anything on the list') item FROM payments p JOIN contributions c ON c.id=p.contribution_id LEFT JOIN registry_items i ON i.id=c.item_id LEFT JOIN goals l ON l.id=c.goal_id WHERE p.provider_ref=?",
        ref,
      );
      if (!p) throw notFound('That payment');
      return p;
    };
    r.get('/sandbox/:ref', (c) => {
      const p = pay(c.req.param('ref'));
      return c.json({
        amount: p.amount,
        method: p.method,
        status: p.status,
        item: p.item,
        payer: p.payer_hint,
        token: p.token,
      });
    });
    r.post('/sandbox/:ref', async (c) => {
      const p = pay(c.req.param('ref')),
        b = await body(c, z.object({ outcome: z.enum(['approve', 'decline']) }));
      const w = await sb.simulate(p.provider_ref, b.outcome);
      applyPaymentEvent(e, await sb.parseWebhook(w.body, () => w.signature));
      return c.json({ token: p.token });
    });
  }
  return r;
}
