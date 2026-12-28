import { type Env, iso, rid } from '../core/env';
/** In-app only for now. SMS, WhatsApp and email delivery would subscribe here and read the outbox. */
export function notify(e: Env, userId: string, title: string, body = '', href = '') {
  e.db.run(
    'INSERT INTO notifications (id,user_id,title,body,href,created_at) VALUES (?,?,?,?,?,?)',
    `nt_${rid()}`,
    userId,
    title,
    body,
    href,
    iso(e),
  );
}
export function notifyRetailer(e: Env, retailerId: string, title: string, body: string, href: string) {
  for (const u of e.db.all<{ id: string }>(
    "SELECT id FROM users WHERE retailer_id=? AND status='active'",
    retailerId,
  ))
    notify(e, u.id, title, body, href);
}
export function notifyAdmins(e: Env, title: string, body: string, href: string) {
  for (const u of e.db.all<{ id: string }>("SELECT id FROM users WHERE role='admin' AND status='active'"))
    notify(e, u.id, title, body, href);
}

/**
 * Tells the person behind a contribution. Most have no account, so this always lands on their receipt page, and in their
 * notifications if they were signed in. `reach` also queues a message to their phone. Nothing sends those automatically yet:
 * until an SMS or WhatsApp provider is connected, an administrator sends them by hand from Admin, Messages. The registry owner
 * is never given the link, because whoever holds it can answer for the giver.
 */
export function tell(e: Env, contributionId: string, title: string, body: string, reach = false) {
  const c = e.db.get('SELECT user_id, token, reach FROM contributions WHERE id=?', contributionId)!;
  e.db.run('INSERT INTO notices VALUES (?,?,?,?,?)', `nc_${rid()}`, contributionId, title, body, iso(e));
  if (c.user_id) notify(e, c.user_id, title, body, `/receipt/${c.token}`);
  if (reach && c.reach)
    e.db.run(
      'INSERT INTO outbox (id,contribution_id,body,created_at) VALUES (?,?,?,?)',
      `ob_${rid()}`,
      contributionId,
      `${title}. ${body}`,
      iso(e),
    );
}
