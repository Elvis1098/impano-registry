/**
 * Shared gifts can't gather money for ever. If one is still short this long after the day itself (or after the first person gave,
 * when there's no date), everyone is refunded. The same rule produces the date guests see and the refund that follows it.
 */
import { SETTLE_DAYS, SETTLE_DAYS_NO_DATE } from '../../shared/domain';
import type { Env } from '../core/env';
const DUE = `max(coalesce(date(r.event_date,'+${SETTLE_DAYS} day'),''), date(min(a.created_at), CASE WHEN r.event_date IS NULL THEN '+${SETTLE_DAYS_NO_DATE} day' ELSE '+${SETTLE_DAYS} day' END))`;
const FROM = "FROM allocations a JOIN registries r ON r.id=a.registry_id WHERE a.status='active'";
export const decideBy = (e: Env, of: 'order' | 'goal', id: string) =>
  e.db.get<{ due: string | null }>(`SELECT ${DUE} due ${FROM} AND a.${of}_id=?`, id)?.due ?? null;
/** The date a first gift made today would get, for people who haven't paid yet. */
export const wouldDecideBy = (e: Env, eventDate: string | null) =>
  e.db.get<{ due: string }>(
    `SELECT max(coalesce(date(?1,'+${SETTLE_DAYS} day'),''), date(?2, CASE WHEN ?1 IS NULL THEN '+${SETTLE_DAYS_NO_DATE} day' ELSE '+${SETTLE_DAYS} day' END)) due`,
    eventDate,
    new Date(e.clock.now()).toISOString(),
  )!.due;
/** Everything still short of its price, with the day it runs out. */
export const unfinished = (e: Env) =>
  e.db.all<{
    order_id: string | null;
    goal_id: string | null;
    registry_id: string;
    due: string;
  }>(`SELECT a.order_id, a.goal_id, a.registry_id, ${DUE} due ${FROM}
  AND a.payout_id IS NULL AND (EXISTS (SELECT 1 FROM orders o WHERE o.id=a.order_id AND o.status='awaiting_contributions') OR EXISTS (SELECT 1 FROM goals g WHERE g.id=a.goal_id AND g.kind='gift' AND g.topped=0 AND g.target>(SELECT coalesce(sum(b.amount),0) FROM allocations b WHERE b.goal_id=g.id AND b.status IN ('active','spent'))))
  AND NOT EXISTS (SELECT 1 FROM contributions c WHERE c.status='pending' AND (c.order_id=a.order_id OR c.goal_id=a.goal_id)) GROUP BY a.order_id, a.goal_id`);
