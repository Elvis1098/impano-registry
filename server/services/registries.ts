import { type Env, type Row, notFound, rid, slugify } from '../core/env';
import { LIVE, POT } from './allocations';
import { wouldDecideBy } from './deadline';
import { anyAmount, listItems, sweep } from './gifting';
import { giftPot, listGoals } from './goals';
export function owned(e: Env, userId: string, id: string) {
  const r = e.db.get('SELECT * FROM registries WHERE id=? AND owner_id=?', id, userId);
  if (!r) throw notFound('That registry');
  return r;
}
/** "Only people with the link" has to mean the link can't be worked out from the title. */
export function uniqueSlug(e: Env, title: string, secret = false) {
  const base = [slugify(title) || 'registry', secret && rid(8)].filter(Boolean).join('-');
  let s = base;
  while (e.db.get('SELECT 1 FROM registries WHERE slug=?', s)) s = `${base}-${rid(4)}`;
  return s;
}
export function stats(e: Env, r: Row) {
  const items = listItems(e, r.id);
  const goals = listGoals(e, r.id, true),
    at = (sql: string) =>
      e.db.get<{ s: number }>(
        `SELECT coalesce(sum(a.amount),0) s FROM allocations a WHERE a.registry_id=? AND ${sql} AND a.status IN ${LIVE}`,
        r.id,
      )!.s;
  const people = e.db.get<{ n: number }>(
      "SELECT count(*) n FROM contributions WHERE registry_id=? AND status='confirmed'",
      r.id,
    )!.n,
    forGifts = at(`(a.kind='item' OR ${POT})`),
    forGoals = at(`a.kind='goal' AND NOT ${POT}`),
    waiting = at("a.kind='waiting'");
  const claims = e.db.get<{ n: number }>(
    "SELECT count(*) n FROM external_claims WHERE registry_id=? AND status='bought'",
    r.id,
  )!.n;
  return {
    items: items.length,
    fromShops: items.filter((i) => i.source === 'partner').length,
    gifted: items.filter((i) => i.state === 'gifted' || i.state === 'claimed').length,
    funding: items.filter((i) => i.state === 'funding').length,
    raised: forGifts + forGoals + waiting,
    forGifts,
    forGoals,
    waiting,
    goals: goals.length,
    goalsReached: goals.filter((g) => ['reached', 'used'].includes(g.state)).length,
    goalsTarget: goals.reduce((s, g) => s + g.target, 0),
    gifts: people + claims,
    value: items.reduce((s, i) => s + i.total, 0),
    views: r.views,
    shares: r.shares,
  };
}
/** Gifts as their owner sees them: with what may be spent from each pot, and the payments asked for. */
export const ownerItems = (e: Env, regId: string) =>
  listItems(e, regId).map((i) => ({
    ...i,
    fund: i.pot ? giftPot(e, regId, i.pot.id) : null,
    claim: i.state === 'claimed' ? claimOf(e, i.id) : null,
  }));
/** Who said they'd get it. Someone who asked to stay anonymous stays anonymous here too, number included. */
const claimOf = (e: Env, itemId: string) => {
  const c = e.db.get("SELECT * FROM external_claims WHERE item_id=? AND status<>'released'", itemId)!;
  return {
    name: c.anonymous ? null : c.name,
    contact: c.anonymous ? '' : c.contact,
    status: c.status,
    at: c.created_at,
  };
};
/** What the owner sees about a registry. Never send this shape to guests. */
export const ownerView = (e: Env, r: Row) => ({
  id: r.id,
  slug: r.slug,
  occasion: r.occasion,
  title: r.title,
  hosts: r.hosts,
  story: r.story,
  eventDate: r.event_date,
  cover: r.cover,
  coverPos: r.cover_pos,
  privacy: r.privacy,
  accessCode: r.access_code,
  status: r.status,
  shortfall: r.shortfall,
  delivery: {
    name: r.delivery_name,
    phone: r.delivery_phone,
    area: r.delivery_area,
    notes: r.delivery_notes,
  },
  handover: r.handover,
  anyAmount: !!r.any_amount,
  showOwner: !!r.show_owner,
  createdAt: r.created_at,
  stats: stats(e, r),
});
/** What anyone with the link sees. No contact details, no address, no anonymous names, no individual amounts. */
export function guestView(e: Env, r: Row) {
  sweep(e);
  const wishes = e.db.all(
    `SELECT name, anonymous, message, at FROM (
       SELECT name, anonymous, message, confirmed_at at FROM contributions WHERE registry_id=?1 AND status='confirmed' AND NOT EXISTS (SELECT 1 FROM goals g WHERE g.id=goal_id AND g.visibility='private')
       UNION ALL SELECT name, anonymous, message, created_at FROM external_claims WHERE registry_id=?1 AND status='bought')
     ORDER BY at DESC LIMIT 60`,
    r.id,
  );
  const owner = e.db.get('SELECT name, photo FROM users WHERE id=?', r.owner_id)!,
    items = listItems(e, r.id),
    goals = listGoals(e, r.id, false);
  return {
    slug: r.slug,
    avatar: owner.photo,
    /** Only if they agreed to it. It's the name on their account, which we haven't checked. */ organiser:
      r.show_owner ? owner.name : null,
    any: anyAmount(e, r, items, goals),
    coverPos: r.cover_pos,
    goals,
    occasion: r.occasion,
    title: r.title,
    hosts: r.hosts,
    story: r.story,
    eventDate: r.event_date,
    cover: r.cover,
    status: r.status,
    shortfall: r.shortfall,
    privacy: r.privacy,
    items: items.map(({ productId: _p, holdReason: _h, pot, ...i }) => ({
      ...i,
      pot: pot && { state: pot.state, topped: pot.topped },
    })),
    shortBy: wouldDecideBy(e, r.event_date),
    givers: wishes.length,
    wishes: wishes
      .filter((w) => w.message)
      .map((w) => ({ name: w.anonymous ? null : w.name, message: w.message, at: w.at })),
  };
}
/** Everyone who gave, for the owner's thank-you list. Anonymous givers stay anonymous here too. */
export function givers(e: Env, registryId: string) {
  return e.db
    .all(
      `SELECT c.id, 'gift' kind, c.name, c.contact, c.anonymous, c.message, c.amount, c.status, c.confirmed_at at, c.thanked_at, coalesce(i.name,l.title,'Anything on the list') item, coalesce(i.id,(SELECT id FROM registry_items WHERE goal_id=l.id),l.id) item_id, coalesce(o.total,CASE l.kind WHEN 'gift' THEN l.target END,0) total, l.id IS NOT NULL AND l.kind<>'gift' goal FROM contributions c LEFT JOIN registry_items i ON i.id=c.item_id LEFT JOIN orders o ON o.id=c.order_id LEFT JOIN goals l ON l.id=c.goal_id WHERE c.registry_id=?1 AND c.status IN ('confirmed','refund_due','refunded')
     UNION ALL SELECT c.id, 'external', c.name, c.contact, c.anonymous, c.message, 0, c.status, c.created_at, c.thanked_at, i.name, i.id, 0, 0 FROM external_claims c JOIN registry_items i ON i.id=c.item_id WHERE c.registry_id=?1 AND c.status<>'released'
     ORDER BY at DESC`,
      registryId,
    )
    .map((g) => ({
      id: g.id,
      kind: g.kind,
      name: g.anonymous ? null : g.name,
      contact: g.anonymous ? '' : g.contact,
      message: g.message,
      amount: g.amount,
      whole: g.amount === g.total && g.total > 0,
      status: g.status,
      at: g.at,
      thanked: !!g.thanked_at,
      item: g.item,
      itemId: g.item_id,
      goal: !!g.goal,
    }));
}
