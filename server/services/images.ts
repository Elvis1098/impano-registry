import { AppError, type Env } from '../core/env';
const MAX = 2_500_000;
const sniff = (b: Uint8Array) =>
  b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff ? 'image/jpeg' : b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47 ? 'image/png'
  : b[0] === 0x52 && b[1] === 0x49 && b[8] === 0x57 && b[9] === 0x45 && b[10] === 0x42 && b[11] === 0x50 ? 'image/webp' : null;
/** Accepts a base64 data URL. The file type comes from its bytes, never from what the sender claims. */
export async function saveUpload(e: Env, dataUrl: string) {
  const m = /^data:image\/[a-z]+;base64,([A-Za-z0-9+/=]+)$/.exec(dataUrl);
  if (!m || m[1]!.length > MAX * 1.4) throw new AppError(422, 'bad_image', 'Use a JPG, PNG or WebP photo under 2.5 MB.');
  const bytes = Uint8Array.from(atob(m[1]!), (c) => c.charCodeAt(0)), mime = sniff(bytes);
  if (!mime || bytes.length > MAX) throw new AppError(422, 'bad_image', 'Use a JPG, PNG or WebP photo under 2.5 MB.');
  return e.storage.saveImage(bytes, mime);
}
export const okImage = (s: string) => s === '' || /^\/(img|uploads)\/[\w./-]+$/.test(s) && !s.includes('..') || /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(s) || /^https:\/\/[^\s"'<>\\]+$/.test(s);
