import type { GoalDraft } from '../ui/goals';
/** A registry in progress. It lives in this browser until the person creates an account and publishes. */
export interface DraftItem {
  source: 'partner' | 'external' | 'custom';
  productId?: string;
  url?: string;
  name: string;
  image: string;
  price: number;
  seller: string;
  imagePos?: string;
  about?: string;
  note?: string;
  qty?: number;
  priority?: string;
  group?: boolean;
}
export interface Draft {
  step: number;
  occasion: string;
  title: string;
  hosts: string;
  eventDate: string;
  story: string;
  cover: string;
  coverPos: string;
  privacy: 'public' | 'unlisted' | 'private';
  anyAmount: boolean;
  showOwner: boolean;
  items: DraftItem[];
  goals: GoalDraft[];
}
export const EMPTY: Draft = {
  step: 0,
  occasion: '',
  title: '',
  hosts: '',
  eventDate: '',
  story: '',
  cover: '',
  coverPos: '50 50 1',
  privacy: 'unlisted',
  anyAmount: true,
  showOwner: true,
  items: [],
  goals: [],
};
/** Photos waiting on this device are the first thing to go if it runs out of room. */
const light = <T extends { image: string }>(x: T): T =>
  x.image.startsWith('data:') ? { ...x, image: '' } : x;
const KEY = 'impano:draft:1';
let memory: Draft = EMPTY;
export function loadDraft(): Draft {
  try {
    const s = localStorage.getItem(KEY);
    if (s) return { ...EMPTY, ...JSON.parse(s) };
  } catch {
    /* fall back to memory */
  }
  return memory;
}
export function saveDraft(d: Draft) {
  memory = d;
  try {
    localStorage.setItem(KEY, JSON.stringify(d));
  } catch {
    try {
      localStorage.setItem(
        KEY,
        JSON.stringify({
          ...d,
          cover: d.cover.startsWith('data:') ? '' : d.cover,
          goals: d.goals.map(light),
          items: d.items.map(light),
        }),
      );
    } catch {
      /* keep in memory */
    }
  }
}
export function clearDraft() {
  memory = EMPTY;
  try {
    localStorage.removeItem(KEY);
  } catch {
    /* nothing stored */
  }
}
export const sameItem = (a: DraftItem, b: DraftItem) =>
  a.productId ? a.productId === b.productId : a.url === b.url && a.name === b.name;
export function addToDraft(i: DraftItem) {
  const d = loadDraft();
  if (!d.items.some((x) => sameItem(x, i))) saveDraft({ ...d, items: [...d.items, i] });
}
