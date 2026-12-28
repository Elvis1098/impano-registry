import { host, registryCode } from './api';
export const registryUrl = (slug: string) => host.shareUrl(`/r/${slug}`);
/** Straight to one gift, so a friend who opens the link sees what they were told about, not a list to search. */
export const giftUrl = (slug: string, id: string) => host.shareUrl(`/r/${slug}/g/${id}`);
/** A private registry's link is no use without its code. Someone who got in with one can pass it on. */
export const withCode = (text: string, slug: string, code = registryCode.get(slug)) =>
  code ? `${text} The code is ${code}.` : text;
export const whatsapp = (text: string, phone = '') =>
  `https://wa.me/${phone.replace(/\D/g, '')}?text=${encodeURIComponent(text)}`;
export async function copy(text: string) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    /* fall through to the older way */
  }
  const t = document.createElement('textarea');
  t.value = text;
  t.style.cssText = 'position:fixed;opacity:0';
  (document.querySelector('dialog[open]') ?? document.body).append(t);
  t.select();
  try {
    return document.execCommand('copy');
  } catch {
    return false;
  } finally {
    t.remove();
  }
}
/** Shrinks a photo in the browser so uploads stay quick on mobile data. */
export async function shrink(file: File, max = 1600): Promise<string> {
  const url = URL.createObjectURL(file);
  try {
    const im = new Image();
    im.src = url;
    await im.decode();
    const k = Math.min(1, max / Math.max(im.naturalWidth, im.naturalHeight)),
      c = document.createElement('canvas');
    c.width = Math.round(im.naturalWidth * k);
    c.height = Math.round(im.naturalHeight * k);
    const x = c.getContext('2d')!;
    x.fillStyle = '#fff';
    x.fillRect(0, 0, c.width, c.height);
    x.drawImage(im, 0, 0, c.width, c.height);
    return c.toDataURL('image/jpeg', 0.84);
  } finally {
    URL.revokeObjectURL(url);
  }
}
