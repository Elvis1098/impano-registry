import { Hono } from 'hono';
import { z } from 'zod';
import { CENTRE, GOAL_KINDS, MIN_POT, OCCASIONS, occasion } from '../../shared/domain';
import { AppError, type Env, type Row, conflict, iso, notFound, rid } from '../core/env';
import { type C, type Vars, body, limit, me, phoneOpt, text } from '../core/http';
import { copyImage, okImage, saveUpload } from '../services/images';
import { releaseClaim } from '../services/claims';
import { unfinished } from '../services/deadline';
import { tell } from '../services/notify';
import { getItem, listItems } from '../services/gifting';
import { type MoveRequest, moneyMap, moveMoney, planMove, showPlan, withdraw } from '../services/allocations';
import {
  addGoal,
  announce,
  editGoal,
  giftPot,
  goalUpdates,
  ownerGoals,
  postUpdate,
  removeGoal,
  requestPayout,
  syncPot,
} from '../services/goals';
import { givers, owned, ownerItems, ownerView, uniqueSlug } from '../services/registries';
import { cancelOrder, retryHeld } from '../services/orders';

const date = z
  .string()
  .refine((s) => s === '' || (/^\d{4}-\d{2}-\d{2}$/.test(s) && !isNaN(+new Date(s))), 'Enter a valid date.');
const url = z
  .string()
  .trim()
  .max(2000)
  .refine((s) => {
    try {
      return ['http:', 'https:'].includes(new URL(s).protocol);
    } catch {
      return false;
    }
  }, 'Paste a full link starting with https://');
const position = z
  .string()
  .regex(/^(\d{1,3}(\.\d+)?) (\d{1,3}(\.\d+)?) [1-3](\.\d+)?$/, 'That position can’t be used.')
  .default(CENTRE);
const priority = z.enum(['most', 'love', 'nice']);
const money = z
  .number({ error: 'Enter a price in RWF.' })
  .int('Use whole francs.')
  .min(500, 'Enter a price of at least 500 RWF.')
  .max(500_000_000, 'That price is too high.');
const many = z.number().int().min(1).max(50).default(1);
const target = z
  .number({ error: 'Enter an amount in RWF.' })
  .int('Use whole francs.')
  .min(5000, 'Enter at least 5,000 RWF.')
  .max(500_000_000, 'That amount is too high.');
const schemas = (e: Env) => {
  const image = z.string().max(3_600_000).refine(okImage(e), 'That image can’t be used.');
  const itemIn = z.discriminatedUnion('source', [
    z.object({
      source: z.literal('partner'),
      productId: z.string(),
      qty: z.number().int().min(1).max(50).default(1),
      priority: priority.default('love'),
      group: z.boolean().optional(),
      note: text(200).default(''),
    }),
    z.object({
      source: z.literal('external'),
      name: text(140, 'Name this gift.'),
      url,
      image: image.default(''),
      imagePos: position,
      about: text(600).default(''),
      price: money,
      seller: text(80).default(''),
      qty: many,
      priority: priority.default('love'),
      group: z.boolean().default(false),
      note: text(200).default(''),
    }),
    z.object({
      source: z.literal('custom'),
      name: text(140, 'Name this gift.'),
      url: url.or(z.literal('')).default(''),
      image: image.default(''),
      imagePos: position,
      about: text(600).default(''),
      price: money.nullable().default(null),
      seller: text(80).default(''),
      qty: many,
      priority: priority.default('love'),
      group: z.boolean().default(false),
      note: text(200).default(''),
    }),
  ]);
  const details = z.object({
    occasion: z.enum(OCCASIONS.map((o) => o.id) as [string, ...string[]]),
    title: text(80, 'Give your registry a title.'),
    hosts: text(80, 'Tell guests who it’s for.'),
    story: text(1200).default(''),
    eventDate: date.default(''),
    cover: image.default(''),
    coverPos: position,
    privacy: z.enum(['public', 'unlisted', 'private']).default('unlisted'),
    anyAmount: z.boolean().default(false),
    showOwner: z.boolean().default(false),
  });
  const goalIn = z.object({
    kind: z.enum(GOAL_KINDS.map((k) => k.id) as [string, ...string[]], {
      error: 'Choose what kind of goal it is.',
    }),
    title: text(80, 'Say what you’re raising money for.'),
    why: text(1200).default(''),
    target,
    deadline: date.default(''),
    image: image.default(''),
    imagePos: position,
    visibility: z.enum(['public', 'private']).default('public'),
  });
  return { image, itemIn, details, goalIn };
};
const spot = z.object({ kind: z.enum(['item', 'goal', 'waiting']), id: z.string().max(40) });
const move = z.object({
  from: spot,
  to: spot,
  amount: z.number({ error: 'Enter an amount.' }).int('Use whole francs.').min(0),
  ask: z.boolean().default(false),
  reason: text(200).default(''),
});

export function ownerRoutes(e: Env) {
  const r = new Hono<Vars>(),
    { image, itemIn, details, goalIn } = schemas(e);
  r.use('*', async (c, next) => {
    me(c);
    await next();
  });
  // A blocked registry can be looked at, but nothing about it can change, and none of its money can move.
  const notBlocked = async (c: C, next: () => Promise<void>) => {
    if (c.req.method !== 'GET' && owned(e, me(c).id, c.req.param('id')!).status === 'blocked')
      throw conflict('This registry has been blocked by our team. Contact support.');
    await next();
  };
  r.use('/registries/:id', notBlocked);
  r.use('/registries/:id/*', notBlocked);
  const potOk = (on: boolean, total: number) => {
    if (on && total < MIN_POT)
      throw new AppError(422, 'invalid', 'Please check the highlighted fields.', {
        price: total
          ? `People can chip in for gifts from ${MIN_POT.toLocaleString('en')} RWF.`
          : 'Enter roughly what it costs, so people know how much to give.',
      });
  };
  const addItem = (regId: string, i: z.output<ReturnType<typeof schemas>['itemIn']>) => {
    const pos = e.db.get<{ n: number }>(
        'SELECT count(*) n FROM registry_items WHERE registry_id=?',
        regId,
      )!.n,
      id = `it_${rid()}`;
    if (pos >= 200) throw conflict('A registry can hold up to 200 gifts.');
    if (i.source === 'partner') {
      const p = e.db.get(
        "SELECT p.*, t.name seller FROM products p JOIN retailers t ON t.id=p.retailer_id WHERE p.id=? AND p.status='active' AND t.status='active'",
        i.productId,
      );
      if (!p)
        throw conflict(
          `${e.db.get('SELECT name FROM products WHERE id=?', i.productId)?.name ?? 'A gift you chose'} isn’t sold here any more. Take it off your list to carry on.`,
          'item_gone',
        );
      if (
        e.db.get(
          "SELECT 1 FROM registry_items WHERE registry_id=? AND product_id=? AND status='active'",
          regId,
          p.id,
        )
      )
        throw conflict(`${p.name} is already on this registry.`, 'duplicate');
      e.db.run(
        'INSERT INTO registry_items (id,registry_id,source,product_id,name,image,price,seller,qty,priority,group_enabled,note,position,created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)',
        id,
        regId,
        'partner',
        p.id,
        p.name,
        p.image,
        p.price,
        p.seller,
        i.qty,
        i.priority,
        (i.group ?? true) ? 1 : 0,
        i.note,
        pos,
        iso(e),
      );
    } else {
      const seller = i.seller || (i.url && new URL(i.url).hostname.replace(/^www\./, '')),
        total = (i.price ?? 0) * i.qty;
      potOk(i.group, total);
      const pot = syncPot(e, regId, {
        goalId: null,
        name: i.name,
        image: i.image,
        imagePos: i.imagePos,
        total,
        on: i.group,
      });
      e.db.run(
        'INSERT INTO registry_items (id,registry_id,source,name,about,image,image_pos,price,url,seller,qty,priority,goal_id,note,position,created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)',
        id,
        regId,
        i.source,
        i.name,
        i.about,
        i.image,
        i.imagePos,
        i.price ?? 0,
        i.url || null,
        seller,
        i.qty,
        i.priority,
        pot,
        i.note,
        pos,
        iso(e),
      );
    }
    return id;
  };
  const code = () => rid(6).toUpperCase();
  r.get('/registries', (c) =>
    c.json(
      e.db
        .all('SELECT * FROM registries WHERE owner_id=? ORDER BY created_at DESC', me(c).id)
        .map((x) => ownerView(e, x)),
    ),
  );
  r.post('/registries', limit(e, 'create', 20, 60_000), async (c) => {
    const b = await body(
        c,
        details.extend({
          items: z.array(itemIn).max(100).default([]),
          goals: z.array(goalIn).max(10).default([]),
        }),
      ),
      id = `rg_${rid()}`;
    const row = e.db.tx(() => {
      e.db.run(
        'INSERT INTO registries (id,slug,owner_id,occasion,title,hosts,story,event_date,cover,cover_pos,privacy,access_code,any_amount,show_owner,created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)',
        id,
        uniqueSlug(e, b.title, b.privacy === 'unlisted'),
        me(c).id,
        b.occasion,
        b.title,
        b.hosts,
        b.story,
        b.eventDate || null,
        b.cover || `/img/s/${occasion(b.occasion).cover}.jpg`,
        b.cover ? b.coverPos : CENTRE,
        b.privacy,
        b.privacy === 'private' ? code() : null,
        b.anyAmount ? 1 : 0,
        b.showOwner ? 1 : 0,
        iso(e),
      );
      for (const i of b.items) addItem(id, i);
      for (const g of b.goals) addGoal(e, id, g);
      return owned(e, me(c).id, id);
    });
    return c.json(ownerView(e, row), 201);
  });
  r.get('/registries/:id', (c) => {
    const g = owned(e, me(c).id, c.req.param('id'));
    return c.json({
      ...ownerView(e, g),
      items: ownerItems(e, g.id),
      goals: ownerGoals(e, g.id),
      givers: givers(e, g.id),
      orders: orders(g.id),
    });
  });
  const orders = (regId: string) =>
    e.db
      .all(
        "SELECT o.id,o.number,o.item_id itemId,o.status,o.hold_reason holdReason,o.total,o.qty,o.note,i.name item,i.image,t.name seller,t.phone sellerPhone,o.updated_at at FROM orders o JOIN registry_items i ON i.id=o.item_id JOIN retailers t ON t.id=o.retailer_id WHERE o.registry_id=? AND o.status NOT IN ('gift_selected') AND EXISTS (SELECT 1 FROM allocations a WHERE a.order_id=o.id AND a.status<>'moved' AND a.status<>'split') ORDER BY o.created_at DESC",
        regId,
      )
      .map((o) => ({
        ...o,
        events: e.db.all(
          'SELECT status,note,created_at at FROM order_events WHERE order_id=? ORDER BY created_at, rowid',
          o.id,
        ),
      }));
  r.patch('/registries/:id', async (c) => {
    const g = owned(e, me(c).id, c.req.param('id'));
    const b = await body(
      c,
      details
        .partial()
        .extend({
          status: z.enum(['active', 'closed']).optional(),
          shortfall: z.enum(['top_up', 'refund']).optional(),
          handover: text(300).optional(),
          newCode: z.boolean().optional(),
          delivery: z
            .object({
              name: text(80, 'Who should the shop ask for?'),
              phone: phoneOpt.refine((v) => v !== '', 'The shop needs a number to call.'),
              area: text(200, 'Where should gifts go?'),
              notes: text(300).default(''),
            })
            .optional(),
        })
        .strict(),
    );
    // zod fills defaults for absent keys, so only apply what was actually sent.
    const sent = new Set(Object.keys(await c.req.json()));
    const set: Row = {};
    const map: Record<string, string> = {
      occasion: 'occasion',
      title: 'title',
      hosts: 'hosts',
      story: 'story',
      cover: 'cover',
      coverPos: 'cover_pos',
      privacy: 'privacy',
      status: 'status',
      shortfall: 'shortfall',
      handover: 'handover',
    };
    for (const [k, col] of Object.entries(map)) if (sent.has(k)) set[col] = (b as Row)[k];
    if (sent.has('anyAmount')) set.any_amount = b.anyAmount ? 1 : 0;
    if (sent.has('showOwner')) set.show_owner = b.showOwner ? 1 : 0;
    const moved = sent.has('eventDate') && (b.eventDate || null) !== g.event_date;
    if (moved) set.event_date = b.eventDate || null;
    // A default picture follows the occasion; a chosen one never changes by itself.
    const usual = (o: string) => `/img/s/${occasion(o).cover}.jpg`;
    if (sent.has('cover') && !b.cover) {
      set.cover = usual(b.occasion ?? g.occasion);
      set.cover_pos = CENTRE;
    } else if (!sent.has('cover') && b.occasion && g.cover === usual(g.occasion))
      set.cover = usual(b.occasion);
    if (b.delivery)
      Object.assign(set, {
        delivery_name: b.delivery.name,
        delivery_phone: b.delivery.phone,
        delivery_area: b.delivery.area,
        delivery_notes: b.delivery.notes,
      });
    if ((b.privacy === 'private' && !g.access_code) || b.newCode) set.access_code = code();
    const keys = Object.keys(set);
    e.db.tx(() => {
      if (keys.length)
        e.db.run(
          `UPDATE registries SET ${keys.map((k) => `${k}=?`).join(',')} WHERE id=?`,
          ...keys.map((k) => set[k]),
          g.id,
        );
      if (b.delivery) retryHeld(e, 'registry_id', g.id);
      // Refund dates follow the day of the event, so people waiting on one are told when it moves.
      if (moved) {
        e.db.run('UPDATE registries SET nudged_at=NULL WHERE id=?', g.id);
        for (const x of unfinished(e).filter((y) => y.registry_id === g.id))
          for (const p of e.db.all(
            `SELECT DISTINCT contribution_id id FROM allocations WHERE status='active' AND ${x.order_id ? 'order_id' : 'goal_id'}=?`,
            x.order_id ?? x.goal_id,
          ))
            tell(
              e,
              p.id,
              `The date of ${g.title} has changed`,
              `If the price still isn’t covered by ${x.due.split('-').reverse().join('/')}, you’ll be refunded.`,
            );
      }
    });
    return c.json(ownerView(e, owned(e, me(c).id, g.id)));
  });
  r.post('/registries/:id/items', async (c) => {
    const g = owned(e, me(c).id, c.req.param('id')),
      b = await body(c, itemIn);
    return c.json(getItem(e, g.id, addItem(g.id, b)), 201);
  });
  r.patch('/registries/:id/items/:item', async (c) => {
    const g = owned(e, me(c).id, c.req.param('id'));
    const b = await body(
        c,
        z.object({
          priority: priority.optional(),
          note: text(200).optional(),
          group: z.boolean().optional(),
          qty: z.number().int().min(1).max(50).optional(),
          name: text(140, 'Name this gift.').optional(),
          price: money.nullable().optional(),
          image: image.optional(),
          imagePos: position.optional(),
          about: text(600).optional(),
          url: url.or(z.literal('')).optional(),
          seller: text(80).optional(),
        }),
      ),
      sent: Row = await c.req.json();
    e.db.tx(() => {
      const it = getItem(e, g.id, c.req.param('item'));
      if (it.source !== 'partner') {
        // Someone has started on it: what it is stays put. A pot's price may still follow the shop's, and everyone who gave is told.
        const paid = it.raised + it.held > 0,
          taken = it.state === 'claimed',
          qty = b.qty ?? it.qty,
          price = b.price === undefined ? it.price : (b.price ?? 0),
          name = b.name ?? it.name,
          on = b.group ?? it.group;
        if (taken && (name !== it.name || price !== it.price || qty !== it.qty || on !== it.group))
          throw conflict('A guest has reserved this gift, so its name, price and quantity are fixed.');
        if (paid && (name !== it.name || qty !== it.qty))
          throw conflict('Someone has already given towards this gift, so its name and quantity are fixed.');
        if (paid && !on)
          throw conflict(
            'Someone has already given towards this gift. You can stop collecting, or remove it.',
          );
        if (!price && (it.source === 'external' || paid))
          throw new AppError(422, 'invalid', 'Please check the highlighted fields.', {
            price: 'Enter a price.',
          });
        const web = b.url === undefined ? it.url : b.url || null;
        if (it.source === 'external' && !web)
          throw new AppError(422, 'invalid', 'Please check the highlighted fields.', {
            url: 'This gift came from a link, so it needs one.',
          });
        const image = b.image ?? it.image,
          imagePos = sent.imagePos === undefined ? it.imagePos : b.imagePos!;
        if (!taken) potOk(on, price * qty);
        // The people who paid chose this from its description, so they hear about anything that changes in it.
        const news =
          paid &&
          it.pot &&
          [
            (b.about ?? it.description) !== it.description && 'its description',
            web !== it.url && 'its link',
            (b.seller ?? it.seller) !== it.seller && 'where it’s from',
            image !== it.image && 'its photo',
          ].filter(Boolean);
        if (news && news.length)
          announce(
            e,
            e.db.get('SELECT * FROM goals WHERE id=?', it.pot!.id)!,
            'change',
            `${g.hosts} changed ${news.join(' and ')}. It’s still ${it.name}, and your money is still only used as you agreed.`,
          );
        const pot = taken
          ? (it.pot?.id ?? null)
          : syncPot(e, g.id, { goalId: it.pot?.id ?? null, name, image, imagePos, total: price * qty, on });
        e.db.run(
          'UPDATE registry_items SET name=?,about=?,image=?,image_pos=?,price=?,url=?,seller=?,qty=?,priority=?,note=?,goal_id=? WHERE id=?',
          name,
          b.about ?? it.description,
          image,
          imagePos,
          price,
          web,
          b.seller ?? it.seller,
          qty,
          b.priority ?? it.priority,
          b.note ?? it.note,
          pot,
          it.id,
        );
        return;
      }
      const busy =
        it.raised + it.held > 0 ||
        it.gifted > 0 ||
        (it.state !== 'unavailable' &&
          it.left <
            Math.min(
              it.qty,
              e.db.get<{ stock: number }>('SELECT stock FROM products WHERE id=?', it.productId)!.stock,
            )) ||
        !['available', 'unavailable'].includes(it.state);
      if (busy && [b.group, b.qty, b.price].some((v) => v !== undefined))
        throw conflict(
          'Someone has already given towards this gift, so its price, quantity and group setting are fixed.',
        );
      const qty = b.qty ?? it.qty;
      const set: Row = {
        priority: b.priority ?? it.priority,
        note: b.note ?? it.note,
        qty,
        group_enabled: (b.group ?? it.group) ? 1 : 0,
      };
      const k = Object.keys(set);
      e.db.run(
        `UPDATE registry_items SET ${k.map((x) => `${x}=?`).join(',')} WHERE id=?`,
        ...k.map((x) => set[x]),
        it.id,
      );
    });
    return c.json(getItem(e, g.id, c.req.param('item')));
  });
  /** Removing a gift people have paid towards means refunding them, so it needs an explicit yes. */
  r.delete('/registries/:id/items/:item', (c) => {
    const g = owned(e, me(c).id, c.req.param('id')),
      how = c.req.query('money') ?? '',
      refund = how === 'refund' || how === 'keep';
    e.db.tx(() => {
      const it = getItem(e, g.id, c.req.param('item'));
      const live = e.db.all(
        "SELECT * FROM orders WHERE item_id=? AND status NOT IN ('cancelled','refunded')",
        it.id,
      );
      if (
        live.some(
          (o) =>
            !['gift_selected', 'awaiting_contributions'].includes(o.status) &&
            !(o.status === 'fully_funded' && o.hold_reason),
        )
      )
        throw conflict('This gift has already been ordered, so it stays on your registry.');
      if (it.held) throw conflict('Someone is paying for this right now. Try again in a few minutes.');
      if (it.given && !refund) throw conflict('People have already contributed to this gift.', 'has_money');
      if (it.state === 'claimed')
        throw conflict(
          'A guest has reserved this gift. Make it available again first, if they’re no longer getting it.',
        );
      if (it.pot) removeGoal(e, g.id, it.pot.id, refund ? how : '');
      for (const o of live)
        cancelOrder(e, o.id, 'The registry owner removed this gift', 'owner', how === 'keep');
      e.db.run("UPDATE registry_items SET status='removed' WHERE id=?", it.id);
    });
    return c.json({ ok: true });
  });
  /** The guest isn't getting it after all, or never answered. Their own page then says the reservation has ended. */
  r.post('/registries/:id/items/:item/release', (c) => {
    const g = owned(e, me(c).id, c.req.param('id'));
    e.db.tx(() => {
      const x = e.db.get(
        "SELECT id FROM external_claims WHERE item_id=? AND registry_id=? AND status<>'released'",
        c.req.param('item'),
        g.id,
      );
      if (!x) throw conflict('Nobody has this reserved.');
      releaseClaim(e, x.id);
    });
    return c.json({ ok: true });
  });
  r.post('/registries/:id/thanks/:gift', async (c) => {
    const g = owned(e, me(c).id, c.req.param('id')),
      b = await body(c, z.object({ thanked: z.boolean() })),
      at = b.thanked ? iso(e) : null,
      id = c.req.param('gift');
    if (
      !e.db.run('UPDATE contributions SET thanked_at=? WHERE id=? AND registry_id=?', at, id, g.id) &&
      !e.db.run('UPDATE external_claims SET thanked_at=? WHERE id=? AND registry_id=?', at, id, g.id)
    )
      throw notFound('That gift');
    return c.json({ ok: true });
  });
  r.post('/registries/:id/orders/:order/problem', limit(e, 'problem', 6, 60_000), async (c) => {
    const g = owned(e, me(c).id, c.req.param('id')),
      b = await body(
        c,
        z.object({
          topic: text(60, 'Choose what went wrong.'),
          details: text(1000, 'Tell us what happened.'),
        }),
      );
    const o = e.db.get('SELECT * FROM orders WHERE id=? AND registry_id=?', c.req.param('order'), g.id);
    if (!o) throw notFound('That order');
    e.db.run(
      'INSERT INTO disputes (id,order_id,opened_by,topic,details,created_at) VALUES (?,?,?,?,?,?)',
      `ds_${rid()}`,
      o.id,
      `Registry owner: ${me(c).name}`,
      b.topic,
      b.details,
      iso(e),
    );
    return c.json({ ok: true }, 201);
  });

  // ---- goals ---------------------------------------------------------------
  const mine = (c: C) => owned(e, me(c).id, c.req.param('id')!),
    goal = (g: Row, id: string) => giftPot(e, g.id, id);
  r.post('/registries/:id/goals', async (c) => {
    const g = mine(c),
      b = await body(c, goalIn);
    return c.json(
      goal(
        g,
        e.db.tx(() => addGoal(e, g.id, b)),
      ),
      201,
    );
  });
  r.patch('/registries/:id/goals/:goal', async (c) => {
    const g = mine(c),
      b = await body(
        c,
        goalIn
          .partial()
          .extend({ status: z.enum(['active', 'closed']).optional() })
          .strict(),
      ),
      sent: Row = await c.req.json();
    // The pot behind a gift is described by the gift itself. All that's decided here is whether it's collecting.
    if (goal(g, c.req.param('goal')).kind === 'gift' && Object.keys(sent).some((k) => k !== 'status'))
      throw conflict('Change this on the gift itself.');
    editGoal(e, g.id, c.req.param('goal'), Object.fromEntries(Object.entries(b).filter(([k]) => k in sent)));
    return c.json(goal(g, c.req.param('goal')));
  });
  r.delete('/registries/:id/goals/:goal', (c) => {
    const how = c.req.query('money');
    if (goal(mine(c), c.req.param('goal')).kind === 'gift') throw conflict('Remove the gift itself.');
    removeGoal(e, mine(c).id, c.req.param('goal'), how === 'refund' || how === 'keep' ? how : '');
    return c.json({ ok: true });
  });
  r.post('/registries/:id/goals/:goal/updates', limit(e, 'update', 10, 60_000), async (c) => {
    const g = mine(c),
      b = await body(c, z.object({ body: text(400, 'Write something first.') }));
    postUpdate(e, g.id, c.req.param('goal'), b.body);
    return c.json(goalUpdates(e, c.req.param('goal')), 201);
  });
  r.post('/registries/:id/goals/:goal/payouts', limit(e, 'payout', 10, 60_000), async (c) => {
    const g = mine(c),
      b = await body(
        c,
        z.object({
          amount: z
            .number({ error: 'Enter an amount.' })
            .int('Use whole francs.')
            .positive('Enter an amount.'),
          payee: text(100, 'Who should be paid?'),
          purpose: text(160, 'What is the payment for?'),
          evidence: text(120, 'Enter an invoice, booking or student number.'),
          topUp: z.boolean().default(false),
        }),
      );
    requestPayout(e, g, c.req.param('goal'), b);
    return c.json(goal(g, c.req.param('goal')), 201);
  });

  // ---- money: seeing it, and moving what may be moved ------------------------
  r.get('/registries/:id/money', (c) => {
    const g = mine(c);
    listItems(e, g.id);
    return c.json(moneyMap(e, g));
  });
  r.post('/registries/:id/moves/preview', async (c) =>
    c.json(showPlan(planMove(e, mine(c), (await body(c, move)) as MoveRequest))),
  );
  r.post('/registries/:id/moves', limit(e, 'move', 20, 60_000), async (c) => {
    const { stamp, ...b } = await body(c, move.extend({ stamp: z.string().max(120) }));
    return c.json(moveMoney(e, mine(c), b as MoveRequest, stamp, me(c).id), 201);
  });
  r.post('/registries/:id/moves/:move/withdraw', (c) => {
    withdraw(e, mine(c), c.req.param('move'));
    return c.json({ ok: true });
  });

  // ---- photos ----------------------------------------------------------------
  r.post('/uploads', limit(e, 'upload', 60, 60_000), async (c) => {
    const b = await body(c, z.object({ image: z.string().max(3_600_000, 'Use a photo under 2.5 MB.') })),
      u = await saveUpload(e, b.image);
    if (c.req.query('for') !== 'profile')
      e.db.run('INSERT INTO photos VALUES (?,?,?,?)', `ph_${rid()}`, me(c).id, u, iso(e));
    return c.json({ url: u }, 201);
  });
  r.get('/photos', (c) =>
    c.json(
      e.db
        .all('SELECT url FROM photos WHERE user_id=? ORDER BY created_at DESC, rowid DESC LIMIT 24', me(c).id)
        .map((x) => x.url),
    ),
  );
  r.patch('/profile', async (c) => {
    const b = await body(c, z.object({ name: text(80, 'Enter your name.'), photo: image }));
    e.db.run('UPDATE users SET name=?, photo=? WHERE id=?', b.name, b.photo, me(c).id);
    return c.json({ ok: true });
  });
  return r;
}
/** Reading a shop link needs no account: people build their list before they sign up. */
export function linkRoutes(e: Env) {
  const r = new Hono<Vars>();
  r.post('/', limit(e, 'link', 15, 60_000), async (c) => {
    const b = await body(c, z.object({ url }));
    if (!e.fetchLink)
      throw new AppError(
        422,
        'no_fetch',
        'This preview can’t read other websites. Fill in the details below and it will work the same.',
      );
    try {
      const m = await e.fetchLink(b.url);
      return c.json({ ...m, image: await copyImage(e, m.image) });
    } catch {
      throw new AppError(
        422,
        'unreadable',
        'That shop didn’t let us read the page. Fill in the details below and it will work the same.',
      );
    }
  });
  return r;
}
