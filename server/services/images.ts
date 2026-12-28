import { AppError, type Env } from '../core/env';
const MAX = 2_500_000;
const sniff = (b: Uint8Array) =>
  b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff
    ? 'image/jpeg'
    : b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47
      ? 'image/png'
      : b[0] === 0x52 && b[1] === 0x49 && b[8] === 0x57 && b[9] === 0x45 && b[10] === 0x42 && b[11] === 0x50
        ? 'image/webp'
        : null;
/** Accepts a base64 data URL. The file type comes from its bytes, never from what the sender claims. */
export async function saveUpload(e: Env, dataUrl: string) {
  const m = /^data:image\/[a-z]+;base64,([A-Za-z0-9+/=]+)$/.exec(dataUrl);
  if (!m || m[1]!.length > MAX * 1.4)
    throw new AppError(422, 'bad_image', 'Use a JPG, PNG or WebP photo under 2.5 MB.');
  const bytes = Uint8Array.from(atob(m[1]!), (c) => c.charCodeAt(0)),
    mime = sniff(bytes);
  if (!mime || bytes.length > MAX)
    throw new AppError(422, 'bad_image', 'Use a JPG, PNG or WebP photo under 2.5 MB.');
  return e.storage.saveImage(bytes, mime);
}
/**
 * Pictures come from us: our own, or uploads. A picture on someone else's server would tell its owner who looked, and one sent inline would be
 * repeated to every guest. The browser preview has no server to upload to, so there an upload is an inline picture.
 */
export const okImage = (e: Env) => (s: string) =>
  s === '' ||
  (/^\/(img|uploads)\/[\w./-]+$/.test(s) && !s.includes('..')) ||
  (!!e.inlineImages && /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(s));
/** Takes a copy of the picture on a shop's page, so guests never load it from there. No picture is better than a broken one. */
export async function copyImage(e: Env, url: string) {
  if (!url || !e.fetchImage) return '';
  try {
    const b = await e.fetchImage(url),
      mime = sniff(b);
    return mime && b.length <= MAX ? await e.storage.saveImage(b, mime) : '';
  } catch {
    return '';
  }
}
