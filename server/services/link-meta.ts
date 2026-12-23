/** Pure parser: turns a shop page's HTML into a gift. Prefers schema.org Product data, then Open Graph, then the title. */
import type { LinkMeta } from '../core/env';
const decode = (s: string) => s.replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(Math.min(parseInt(h, 16), 0x10ffff))).replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Math.min(+n, 0x10ffff))).replace(/&quot;/g, '"').replace(/&(apos|#39);/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();
export const parsePrice = (v: unknown) => {
  let s = String(v ?? '').replace(/[^\d.,]/g, ''); if (!s) return null;
  // "1.299,00" and "1,299.00" both occur; the last separator is decimal only when 1–2 digits follow it.
  const m = /[.,](\d{1,2})$/.exec(s); s = m ? s.slice(0, m.index).replace(/[.,]/g, '') + '.' + m[1] : s.replace(/[.,]/g, '');
  const n = Number(s); return Number.isFinite(n) && n > 0 ? n : null;
};
function product(x: any, depth = 0): any {
  if (!x || typeof x !== 'object' || depth > 6) return null;
  if (Array.isArray(x)) { for (const y of x) { const p = product(y, depth + 1); if (p) return p; } return null; }
  if ([x['@type']].flat().some((t) => t === 'Product' || t === 'ProductGroup')) return x;
  return product(x['@graph'], depth + 1) ?? product(x.mainEntity, depth + 1);
}
export function parseLink(html: string, url: string): LinkMeta {
  const meta: Record<string, string> = {};
  for (const [tag] of html.matchAll(/<meta\b[^>]*>/gi)) {
    const at = (n: string) => new RegExp(`\\b${n}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`, 'i').exec(tag);
    const k = at('property') ?? at('name') ?? at('itemprop'), v = at('content');
    if (k && v) meta[(k[1] ?? k[2])!.toLowerCase()] ??= decode(v[1] ?? v[2] ?? '');
  }
  let p: any = null;
  for (const [, j] of html.matchAll(/<script[^>]*application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi)) { try { p ??= product(JSON.parse(j!)); } catch { /* malformed blocks are common */ } }
  const offer = [p?.offers].flat()[0], img = [p?.image].flat()[0];
  const name = decode(String(p?.name ?? '')) || meta['og:title'] || decode(/<title[^>]*>([\s\S]*?)<\/title>/i.exec(html)?.[1] ?? '');
  let image = (typeof img === 'string' ? img : img?.url) || meta['og:image:secure_url'] || meta['og:image'] || meta['twitter:image'] || '';
  try { image = image && new URL(decode(image), url).href; if (!image.startsWith('https://')) image = ''; } catch { image = ''; }
  if (!name) throw new Error('Nothing readable');
  return { name: name.slice(0, 140), image, price: parsePrice(offer?.price ?? offer?.lowPrice ?? meta['product:price:amount'] ?? meta['og:price:amount'] ?? meta.price),
    currency: String(offer?.priceCurrency ?? meta['product:price:currency'] ?? meta['og:price:currency'] ?? meta.pricecurrency ?? '').toUpperCase().slice(0, 3), retailer: (meta['og:site_name'] || new URL(url).hostname.replace(/^www\./, '')).slice(0, 80), url };
}
