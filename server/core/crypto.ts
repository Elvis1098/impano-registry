const te = new TextEncoder();
const hex = (b: ArrayBuffer | Uint8Array) =>
  Array.from(new Uint8Array(b as ArrayBuffer), (x) => x.toString(16).padStart(2, '0')).join('');
const unhex = (s: string) => new Uint8Array((s.match(/../g) ?? []).map((x) => parseInt(x, 16)));
export function safeEqual(a: string, b: string) {
  if (a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}
export const sha256 = async (s: string) => hex(await crypto.subtle.digest('SHA-256', te.encode(s)));
export async function hmac(secret: string, body: string) {
  const k = await crypto.subtle.importKey(
    'raw',
    te.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  return hex(await crypto.subtle.sign('HMAC', k, te.encode(body)));
}
async function derive(pw: string, salt: Uint8Array, iterations: number) {
  const k = await crypto.subtle.importKey('raw', te.encode(pw), 'PBKDF2', false, ['deriveBits']);
  return hex(
    await crypto.subtle.deriveBits(
      { name: 'PBKDF2', hash: 'SHA-256', salt: salt as BufferSource, iterations },
      k,
      256,
    ),
  );
}
export async function hashPassword(pw: string, iterations = 600_000) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  return `pbkdf2$${iterations}$${hex(salt)}$${await derive(pw, salt, iterations)}`;
}
export async function verifyPassword(pw: string, stored: string) {
  const [, it, salt, want] = stored.split('$');
  return safeEqual(await derive(pw, unhex(salt ?? ''), Number(it) || 1), want ?? '');
}
