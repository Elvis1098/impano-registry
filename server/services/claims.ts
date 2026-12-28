/** Gifts guests buy themselves. All we can do is stop two people buying the same thing, and make sure nobody can block one for ever. */
import { MIN_POT } from '../../shared/domain';
import { AppError, type Env, type Row, conflict, iso, notFound, rid } from '../core/env';
import { getItem } from './gifting';
import { syncPot } from './goals';
import { notify } from './notify';

export function claimGift(
  e: Env,
  reg: Row,
  itemId: string,
  b: { name: string; contact: string; anonymous: boolean; message: string; qty: number },
) {
  if (reg.status !== 'active') throw conflict('This registry is no longer taking gifts.');
  const token = rid(26);
  e.db.tx(() => {
    const it = getItem(e, reg.id, itemId);
    let id = it.id;
    if (it.source === 'partner') throw conflict('This gift is bought on Impano.');
    if (it.raised || it.held)
      throw conflict(
        'People have started giving towards this one, so it can’t be bought separately. You can still add to it.',
        'gone',
      );
    if (it.state !== 'available') throw conflict('Someone else has just reserved this gift.', 'gone');
    if (b.qty > it.qty)
      throw new AppError(422, 'too_many', `Only ${it.qty} left to get.`, {
        qty: `Only ${it.qty} left to get.`,
      });
    // Someone getting two of six takes those two off the list; the other four stay where everyone can find them.
    if (b.qty < it.qty) {
      id = `it_${rid()}`;
      const left = it.qty - b.qty,
        total = it.price * left;
      e.db.run(
        `INSERT INTO registry_items (id,registry_id,source,name,about,image,image_pos,price,url,seller,qty,priority,note,position,created_at,split_from) SELECT ?,registry_id,source,name,about,image,image_pos,price,url,seller,?,priority,note,position,created_at,id FROM registry_items WHERE id=?`,
        id,
        b.qty,
        it.id,
      );
      e.db.run('UPDATE registry_items SET qty=? WHERE id=?', left, it.id);
      if (it.pot)
        syncPot(e, reg.id, {
          goalId: it.pot.id,
          name: it.name,
          image: it.image,
          imagePos: it.imagePos,
          total,
          on: it.group && total >= MIN_POT,
        });
    }
    e.db.run(
      'INSERT INTO external_claims VALUES (?,?,?,?,?,?,?,?,?,?,?)',
      `cl_${rid()}`,
      token,
      id,
      reg.id,
      b.name,
      b.contact,
      b.anonymous ? 1 : 0,
      b.message,
      'reserved',
      null,
      iso(e),
    );
    notify(
      e,
      reg.owner_id,
      `${b.anonymous ? 'Someone' : b.name} reserved ${it.name}`,
      'They’ll buy it themselves and get it to you.',
      `/me/r/${reg.id}`,
    );
  });
  return token;
}
/** Puts a reserved gift back on the list, joining it up again with the ones it was taken from. */
export function releaseClaim(e: Env, claimId: string) {
  e.db.tx(() => {
    const c = e.db.get("SELECT * FROM external_claims WHERE id=? AND status<>'released'", claimId);
    if (!c) throw notFound('That reservation');
    e.db.run("UPDATE external_claims SET status='released' WHERE id=?", c.id);
    const from = e.db.get('SELECT * FROM registry_items WHERE id=?', c.item_id)!,
      main =
        from.split_from &&
        e.db.get("SELECT id FROM registry_items WHERE id=? AND status='active'", from.split_from);
    if (!main) return;
    const it = getItem(e, c.registry_id, main.id);
    if (it.state !== 'available' || it.held || it.raised) return;
    const qty = it.qty + from.qty;
    e.db.run('UPDATE registry_items SET qty=? WHERE id=?', qty, it.id);
    e.db.run("UPDATE registry_items SET status='removed' WHERE id=?", from.id);
    if (it.pot)
      syncPot(e, c.registry_id, {
        goalId: it.pot.id,
        name: it.name,
        image: it.image,
        imagePos: it.imagePos,
        total: it.price * qty,
        on: it.group,
      });
  });
}
