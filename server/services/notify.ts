import { type Env, iso, rid } from '../core/env';
/** In-app only for now. SMS, WhatsApp and email delivery would subscribe here. */
export function notify(e: Env, userId: string, title: string, body = '', href = '') {
  e.db.run('INSERT INTO notifications (id,user_id,title,body,href,created_at) VALUES (?,?,?,?,?,?)', `nt_${rid()}`, userId, title, body, href, iso(e));
}
export function notifyRetailer(e: Env, retailerId: string, title: string, body: string, href: string) {
  for (const u of e.db.all<{ id: string }>("SELECT id FROM users WHERE retailer_id=? AND status='active'", retailerId)) notify(e, u.id, title, body, href);
}
export function notifyAdmins(e: Env, title: string, body: string, href: string) {
  for (const u of e.db.all<{ id: string }>("SELECT id FROM users WHERE role='admin' AND status='active'")) notify(e, u.id, title, body, href);
}
