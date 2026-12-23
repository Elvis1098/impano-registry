import { Hono } from 'hono';
import { z } from 'zod';
import { OCCASIONS, occasion } from '../../shared/domain';
import { AppError, type Env, type Row, conflict, iso, notFound, rid } from '../core/env';
import { type Vars, body, limit, me, phoneOpt, text } from '../core/http';
import { okImage, saveUpload } from '../services/images';
import { getItem, listItems } from '../services/gifting';
import { givers, owned, ownerView, uniqueSlug } from '../services/registries';
import { cancelOrder, retryHeld } from '../services/orders';

const date = z.string().refine((s) => s === '' || (/^\d{4}-\d{2}-\d{2}$/.test(s) && !isNaN(+new Date(s))), 'Enter a valid date.');
const image = z.string().max(3_600_000).refine(okImage, 'That image can’t be used.');
const url = z.string().trim().max(2000).refine((s) => { try { return ['http:', 'https:'].includes(new URL(s).protocol); } catch { return false; } }, 'Paste a full link starting with https://');
const priority = z.enum(['most', 'love', 'nice']);
const money = z.number({ error: 'Enter a price in RWF.' }).int('Use whole francs.').min(500, 'Enter a price of at least 500 RWF.').max(500_000_000, 'That price is too high.');
const itemIn = z.discriminatedUnion('source', [
  z.object({ source: z.literal('partner'), productId: z.string(), qty: z.number().int().min(1).max(50).default(1), priority: priority.default('love'), group: z.boolean().optional(), note: text(200).default('') }),
  z.object({ source: z.literal('external'), name: text(140, 'Name this gift.'), url, image: image.default(''), price: money, seller: text(80).default(''), qty: z.number().int().min(1).max(50).default(1), priority: priority.default('love'), note: text(200).default('') }),
]);
const details = z.object({
  occasion: z.enum(OCCASIONS.map((o) => o.id) as [string, ...string[]]), title: text(80, 'Give your registry a title.'), hosts: text(80, 'Tell guests who it’s for.'), story: text(1200).default(''),
  eventDate: date.default(''), cover: image.default(''), privacy: z.enum(['public', 'unlisted', 'private']).default('unlisted'),
});
export const GROUP_DEFAULT_FROM = 100_000;

export function ownerRoutes(e: Env) {
  const r = new Hono<Vars>();
  r.use('*', async (c, next) => { me(c); await next(); });
  const addItem = (regId: string, i: z.output<typeof itemIn>) => {
    const pos = e.db.get<{ n: number }>('SELECT count(*) n FROM registry_items WHERE registry_id=?', regId)!.n, id = `it_${rid()}`;
    if (pos >= 200) throw conflict('A registry can hold up to 200 gifts.');
    if (i.source === 'partner') {
      const p = e.db.get("SELECT p.*, t.name seller FROM products p JOIN retailers t ON t.id=p.retailer_id WHERE p.id=? AND p.status='active' AND t.status='active'", i.productId);
      if (!p) throw notFound('That gift');
      if (e.db.get("SELECT 1 FROM registry_items WHERE registry_id=? AND product_id=? AND status='active'", regId, p.id)) throw conflict(`${p.name} is already on this registry.`, 'duplicate');
      e.db.run('INSERT INTO registry_items (id,registry_id,source,product_id,name,image,price,seller,qty,priority,group_enabled,note,position,created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)', id, regId, 'partner', p.id, p.name, p.image, p.price, p.seller, i.qty, i.priority, (i.group ?? p.price >= GROUP_DEFAULT_FROM) && i.qty === 1 ? 1 : 0, i.note, pos, iso(e));
    } else {
      let seller = i.seller; if (!seller) seller = new URL(i.url).hostname.replace(/^www\./, '');
      e.db.run('INSERT INTO registry_items (id,registry_id,source,name,image,price,url,seller,qty,priority,note,position,created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)', id, regId, 'external', i.name, i.image, i.price, i.url, seller, i.qty, i.priority, i.note, pos, iso(e));
    }
    return id;
  };
  const code = () => rid(6).toUpperCase();
  r.get('/registries', (c) => c.json(e.db.all('SELECT * FROM registries WHERE owner_id=? ORDER BY created_at DESC', me(c).id).map((x) => ownerView(e, x))));
  r.post('/registries', limit(e, 'create', 20, 60_000), async (c) => {
    const b = await body(c, details.extend({ items: z.array(itemIn).max(100).default([]) })), id = `rg_${rid()}`;
    const row = e.db.tx(() => {
      e.db.run('INSERT INTO registries (id,slug,owner_id,occasion,title,hosts,story,event_date,cover,privacy,access_code,created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)',
        id, uniqueSlug(e, b.title), me(c).id, b.occasion, b.title, b.hosts, b.story, b.eventDate || null, b.cover || `/img/s/${occasion(b.occasion).cover}.jpg`, b.privacy, b.privacy === 'private' ? code() : null, iso(e));
      for (const i of b.items) addItem(id, i);
      return owned(e, me(c).id, id);
    });
    return c.json(ownerView(e, row), 201);
  });
  r.get('/registries/:id', (c) => { const g = owned(e, me(c).id, c.req.param('id')); return c.json({ ...ownerView(e, g), items: listItems(e, g.id), givers: givers(e, g.id), orders: orders(g.id) }); });
  const orders = (regId: string) => e.db.all("SELECT o.id,o.number,o.item_id itemId,o.status,o.hold_reason holdReason,o.total,o.qty,o.note,i.name item,i.image,t.name seller,t.phone sellerPhone,o.updated_at at FROM orders o JOIN registry_items i ON i.id=o.item_id JOIN retailers t ON t.id=o.retailer_id WHERE o.registry_id=? AND o.status NOT IN ('gift_selected') AND EXISTS (SELECT 1 FROM contributions c WHERE c.order_id=o.id AND c.status IN ('confirmed','refund_due','refunded')) ORDER BY o.created_at DESC", regId)
    .map((o) => ({ ...o, events: e.db.all('SELECT status,note,created_at at FROM order_events WHERE order_id=? ORDER BY created_at, rowid', o.id) }));
  r.patch('/registries/:id', async (c) => {
    const g = owned(e, me(c).id, c.req.param('id'));
    const b = await body(c, details.partial().extend({ status: z.enum(['active', 'closed']).optional(), shortfall: z.enum(['top_up', 'refund']).optional(), newCode: z.boolean().optional(),
      delivery: z.object({ name: text(80, 'Who should the shop ask for?'), phone: phoneOpt.refine((v) => v !== '', 'The shop needs a number to call.'), area: text(200, 'Where should gifts go?'), notes: text(300).default('') }).optional() }).strict());
    if (g.status === 'blocked') throw conflict('This registry has been blocked by our team. Contact support.');
    // zod fills defaults for absent keys, so only apply what was actually sent.
    const sent = new Set(Object.keys(await c.req.json()));
    const set: Row = {};
    const map: Record<string, string> = { occasion: 'occasion', title: 'title', hosts: 'hosts', story: 'story', cover: 'cover', privacy: 'privacy', status: 'status', shortfall: 'shortfall' };
    for (const [k, col] of Object.entries(map)) if (sent.has(k)) set[col] = (b as Row)[k];
    if (sent.has('eventDate')) set.event_date = b.eventDate || null;
    if (sent.has('cover') && !b.cover) set.cover = `/img/s/${occasion(b.occasion ?? g.occasion).cover}.jpg`;
    if (b.delivery) Object.assign(set, { delivery_name: b.delivery.name, delivery_phone: b.delivery.phone, delivery_area: b.delivery.area, delivery_notes: b.delivery.notes });
    if ((b.privacy === 'private' && !g.access_code) || b.newCode) set.access_code = code();
    const keys = Object.keys(set);
    e.db.tx(() => {
      if (keys.length) e.db.run(`UPDATE registries SET ${keys.map((k) => `${k}=?`).join(',')} WHERE id=?`, ...keys.map((k) => set[k]), g.id);
      if (b.delivery) retryHeld(e, 'registry_id', g.id);
    });
    return c.json(ownerView(e, owned(e, me(c).id, g.id)));
  });
  r.post('/registries/:id/items', async (c) => { const g = owned(e, me(c).id, c.req.param('id')), b = await body(c, itemIn); return c.json(getItem(e, g.id, addItem(g.id, b)), 201); });
  r.patch('/registries/:id/items/:item', async (c) => {
    const g = owned(e, me(c).id, c.req.param('id'));
    const b = await body(c, z.object({ priority: priority.optional(), note: text(200).optional(), group: z.boolean().optional(), qty: z.number().int().min(1).max(50).optional(), name: text(140, 'Name this gift.').optional(), price: money.optional(), image: image.optional() }));
    e.db.tx(() => {
      const it = getItem(e, g.id, c.req.param('item'));
      const busy = it.raised + it.held > 0 || it.gifted > 0 || !['available', 'unavailable'].includes(it.state);
      if (busy && [b.group, b.qty, b.price].some((v) => v !== undefined)) throw conflict('Someone has already given towards this gift, so its price, quantity and group setting are fixed.');
      const qty = b.qty ?? it.qty;
      const set: Row = { priority: b.priority ?? it.priority, note: b.note ?? it.note, qty };
      if (it.source === 'partner') set.group_enabled = (b.group ?? it.group) && qty === 1 ? 1 : 0;
      else Object.assign(set, { name: b.name ?? it.name, price: b.price ?? it.price, image: b.image ?? it.image });
      const k = Object.keys(set); e.db.run(`UPDATE registry_items SET ${k.map((x) => `${x}=?`).join(',')} WHERE id=?`, ...k.map((x) => set[x]), it.id);
    });
    return c.json(getItem(e, g.id, c.req.param('item')));
  });
  /** Removing a gift people have paid towards means refunding them, so it needs an explicit yes. */
  r.delete('/registries/:id/items/:item', (c) => {
    const g = owned(e, me(c).id, c.req.param('id')), refund = c.req.query('refund') === '1';
    e.db.tx(() => {
      const it = getItem(e, g.id, c.req.param('item'));
      const live = e.db.all("SELECT * FROM orders WHERE item_id=? AND status NOT IN ('cancelled','refunded')", it.id);
      if (live.some((o) => !['gift_selected', 'awaiting_contributions'].includes(o.status))) throw conflict('This gift has already been ordered, so it stays on your registry.');
      if (it.held) throw conflict('Someone is paying for this right now. Try again in a few minutes.');
      if (it.raised && !refund) throw conflict('People have already contributed to this gift.', 'has_money');
      if (it.state === 'claimed') throw conflict('A guest has reserved this gift. Ask them to release it first.');
      for (const o of live) cancelOrder(e, o.id, 'The registry owner removed this gift', 'owner');
      e.db.run("UPDATE registry_items SET status='removed' WHERE id=?", it.id);
    });
    return c.json({ ok: true });
  });
  r.post('/registries/:id/thanks/:gift', async (c) => {
    const g = owned(e, me(c).id, c.req.param('id')), b = await body(c, z.object({ thanked: z.boolean() })), at = b.thanked ? iso(e) : null, id = c.req.param('gift');
    if (!e.db.run('UPDATE contributions SET thanked_at=? WHERE id=? AND registry_id=?', at, id, g.id) && !e.db.run('UPDATE external_claims SET thanked_at=? WHERE id=? AND registry_id=?', at, id, g.id)) throw notFound('That gift');
    return c.json({ ok: true });
  });
  r.post('/registries/:id/orders/:order/problem', limit(e, 'problem', 6, 60_000), async (c) => {
    const g = owned(e, me(c).id, c.req.param('id')), b = await body(c, z.object({ topic: text(60, 'Choose what went wrong.'), details: text(1000, 'Tell us what happened.') }));
    const o = e.db.get('SELECT * FROM orders WHERE id=? AND registry_id=?', c.req.param('order'), g.id); if (!o) throw notFound('That order');
    e.db.run('INSERT INTO disputes (id,order_id,opened_by,topic,details,created_at) VALUES (?,?,?,?,?,?)', `ds_${rid()}`, o.id, `Registry owner: ${me(c).name}`, b.topic, b.details, iso(e));
    return c.json({ ok: true }, 201);
  });
  r.post('/uploads', limit(e, 'upload', 20, 60_000), async (c) => { const b = await body(c, z.object({ image: z.string().max(3_600_000, 'Use a photo under 2.5 MB.') })); return c.json({ url: await saveUpload(e, b.image) }, 201); });
  return r;
}
/** Reading a shop link needs no account: people build their list before they sign up. */
export function linkRoutes(e: Env) {
  const r = new Hono<Vars>();
  r.post('/', limit(e, 'link', 15, 60_000), async (c) => {
    const b = await body(c, z.object({ url }));
    if (!e.fetchLink) throw new AppError(422, 'no_fetch', 'This preview can’t read other websites. Fill in the details below and it will work the same.');
    try { return c.json(await e.fetchLink(b.url)); }
    catch { throw new AppError(422, 'unreadable', 'That shop didn’t let us read the page. Fill in the details below and it will work the same.'); }
  });
  return r;
}
