import { DEFAULT_COMMISSION_BPS } from '../../shared/domain';
import type { Env } from '../core/env';
/** Most specific rule wins: retailer + category, then retailer, then category, then the platform default. */
export function rateFor(e: Env, retailerId: string, category: string) {
  const r = e.db.get<{ rate_bps: number }>(
    `SELECT rate_bps FROM commission_rules WHERE (retailer_id=? OR retailer_id IS NULL) AND (category=? OR category IS NULL)
     ORDER BY (retailer_id IS NOT NULL)*2 + (category IS NOT NULL) DESC LIMIT 1`,
    retailerId,
    category,
  );
  return r?.rate_bps ?? DEFAULT_COMMISSION_BPS;
}
