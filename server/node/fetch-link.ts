/**
 * Fetches a page someone pasted, without letting them point us at our own network. The address check happens
 * inside the socket's DNS lookup, so the address we vet is the address we connect to (no rebinding window).
 */
import dns from 'node:dns';
import http from 'node:http';
import https from 'node:https';
import net from 'node:net';
import { parseLink } from '../services/link-meta';
const blocked = new net.BlockList();
for (const [a, b] of [
  ['0.0.0.0', 8],
  ['10.0.0.0', 8],
  ['100.64.0.0', 10],
  ['127.0.0.0', 8],
  ['169.254.0.0', 16],
  ['172.16.0.0', 12],
  ['192.0.0.0', 24],
  ['192.168.0.0', 16],
  ['198.18.0.0', 15],
  ['224.0.0.0', 3],
] as const)
  blocked.addSubnet(a, b, 'ipv4');
export const isPublic = (ip: string) => {
  if (net.isIPv4(ip)) return !blocked.check(ip, 'ipv4');
  // Only global unicast, minus ranges that embed or tunnel an IPv4 address.
  const v = ip.toLowerCase();
  return /^[23][0-9a-f]{3}:/.test(v) && !/^(2002:|2001:0?:|2001::|2001:db8:)/.test(v);
};
type Got = { status: number; location?: string; html: string; bytes: Buffer };
type Get = (u: URL) => Promise<Omit<Got, 'bytes'> & { bytes?: Buffer }>;
const fetcher =
  (accept: string, kind: RegExp, max: number, partial: boolean): ((u: URL) => Promise<Got>) =>
  (u) =>
    new Promise((ok, no) => {
      if (net.isIP(u.hostname.replace(/[[\]]/g, '')) && !isPublic(u.hostname.replace(/[[\]]/g, '')))
        return no(new Error('Private address'));
      const lookup = (h: string, o: any, cb: any) =>
        dns.lookup(h, { ...o, all: true }, (err, list: any) => {
          if (err) return cb(err);
          if (!list.length || list.some((a: any) => !isPublic(a.address)))
            return cb(new Error('Private address'));
          o.all ? cb(null, list) : cb(null, list[0].address, list[0].family);
        });
      const r = (u.protocol === 'https:' ? https : http).get(
        u,
        {
          lookup,
          headers: {
            'user-agent': 'Mozilla/5.0 (compatible; GiftLinkPreview/1.0)',
            accept,
            'accept-language': 'en',
          },
        },
        (res) => {
          const status = res.statusCode ?? 0;
          if (status >= 300 && status < 400) {
            res.destroy();
            return ok({ status, location: res.headers.location, html: '', bytes: Buffer.alloc(0) });
          }
          if (status !== 200 || !kind.test(res.headers['content-type'] ?? '')) {
            res.destroy();
            return no(new Error(`Unreadable (${status})`));
          }
          const parts: Buffer[] = [];
          let n = 0;
          res.on('data', (b: Buffer) => {
            parts.push(b);
            n += b.length;
            if (n > max) {
              res.destroy();
              if (partial) ok({ status, html: Buffer.concat(parts).toString(), bytes: Buffer.alloc(0) });
              else no(new Error('Too large'));
            }
          });
          res.on('end', () => {
            const bytes = Buffer.concat(parts);
            ok({ status, html: partial ? bytes.toString() : '', bytes });
          });
          res.on('error', no);
        },
      );
      const t = setTimeout(() => r.destroy(new Error('Timed out')), 7000);
      r.on('close', () => clearTimeout(t));
      r.on('error', no);
    });
const page = fetcher('text/html', /html/, 2_000_000, true),
  picture = fetcher('image/webp,image/jpeg,image/png', /^image\//, 2_500_000, false);
async function follow<T extends { location?: string }>(raw: string, via: (u: URL) => Promise<T>) {
  let u = new URL(raw);
  for (let hop = 0; hop < 5; hop++) {
    if (!['http:', 'https:'].includes(u.protocol) || !['', '80', '443'].includes(u.port) || u.username)
      throw new Error('Unsupported address');
    const r = await via(u);
    if (!r.location) return { r, u };
    u = new URL(r.location, u);
  }
  throw new Error('Too many redirects');
}
export async function fetchLink(raw: string, via: Get = page) {
  const { r, u } = await follow(raw, via);
  return parseLink(r.html, u.href);
}
export const fetchImage = async (raw: string) => new Uint8Array((await follow(raw, picture)).r.bytes);
