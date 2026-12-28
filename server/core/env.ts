/** Everything the application needs from its host. Node supplies one implementation, the in-browser preview another. */
export type Param = string | number | null;
export type Row = Record<string, any>;
export interface Db {
  exec(sql: string): void;
  run(sql: string, ...p: Param[]): number;
  get<T = Row>(sql: string, ...p: Param[]): T | undefined;
  all<T = Row>(sql: string, ...p: Param[]): T[];
  /** Synchronous and serialised, so check-then-write inside is race-free. */
  tx<T>(fn: () => T): T;
}
export interface Storage {
  saveImage(bytes: Uint8Array, mime: string): Promise<string>;
}
export interface LinkMeta {
  name: string;
  image: string;
  price: number | null;
  currency: string;
  retailer: string;
  url: string;
}
export interface Env {
  db: Db;
  storage: Storage;
  payments: import('../services/payment-provider').PaymentProvider;
  fetchLink: ((url: string) => Promise<LinkMeta>) | null;
  /** Downloads a picture from another site, refusing private addresses and anything too large. */
  fetchImage?: (url: string) => Promise<Uint8Array>;
  inlineImages?: boolean;
  demo: boolean;
  secureCookies: boolean;
  /** Origins allowed to send state-changing requests, besides same-origin. */
  clock: { now(): number };
}
export class AppError extends Error {
  constructor(
    public status: 400 | 401 | 403 | 404 | 409 | 422 | 429 | 502,
    public code: string,
    message: string,
    public fields?: Record<string, string>,
  ) {
    super(message);
  }
}
export const notFound = (what = 'That page') => new AppError(404, 'not_found', `${what} could not be found.`);
export const conflict = (m: string, code = 'conflict') => new AppError(409, code, m);

const ALPHA = 'abcdefghijkmnpqrstuvwxyz23456789';
export function rid(len = 14) {
  const b = crypto.getRandomValues(new Uint8Array(len));
  return Array.from(b, (x) => ALPHA[x % 32]).join('');
}
export const iso = (e: Env, offsetMs = 0) => new Date(e.clock.now() + offsetMs).toISOString();
export const slugify = (s: string) =>
  s
    .normalize('NFKD')
    .replace(/[\u0300-\u036f’'“”]/g, '')
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48)
    .replace(/-+$/, '');
