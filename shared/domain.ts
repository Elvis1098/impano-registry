/** Vocabulary shared by server and client: statuses, labels, money. No I/O here. */
export const OCCASIONS = [
  { id: 'wedding', label: 'Wedding', plural: 'Weddings', cover: 'wedding', prompt: 'Aline & Eric’s wedding' },
  { id: 'birthday', label: 'Birthday', plural: 'Birthdays', cover: 'birthday', prompt: 'Keza turns 30' },
  { id: 'baby', label: 'Baby shower', plural: 'Baby showers', cover: 'baby', prompt: 'Welcoming Baby Uwase' },
  { id: 'home', label: 'Housewarming', plural: 'Housewarmings', cover: 'home', prompt: 'Our first home in Kacyiru' },
  { id: 'graduation', label: 'Graduation', plural: 'Graduations', cover: 'graduation', prompt: 'Patrick’s graduation' },
  { id: 'anniversary', label: 'Anniversary', plural: 'Anniversaries', cover: 'wedding', prompt: 'Ten years together' },
  { id: 'festive', label: 'Christmas & holidays', plural: 'Christmas & holidays', cover: 'festive', prompt: 'Christmas with the Mugishas' },
  { id: 'wishlist', label: 'Personal wishlist', plural: 'Wishlists', cover: 'shelf', prompt: 'Things I’m wishing for' },
  { id: 'other', label: 'Something else', plural: 'Other occasions', cover: 'hero', prompt: 'Give it a name' },
] as const;
export type OccasionId = (typeof OCCASIONS)[number]['id'];
export const occasion = (id: string) => OCCASIONS.find((o) => o.id === id) ?? OCCASIONS[OCCASIONS.length - 1]!;

export const CATEGORIES = [
  { id: 'appliances', label: 'Appliances' },
  { id: 'kitchen', label: 'Kitchen & dining' },
  { id: 'living', label: 'Living room' },
  { id: 'bedroom', label: 'Bed & bath' },
  { id: 'baby', label: 'Baby & kids' },
  { id: 'tech', label: 'Tech & travel' },
  { id: 'craft', label: 'Made in Rwanda' },
] as const;
export const categoryLabel = (id: string) => CATEGORIES.find((c) => c.id === id)?.label ?? 'Other';

export const PRIORITIES = [
  { id: 'most', label: 'Most wanted' },
  { id: 'love', label: 'Would love' },
  { id: 'nice', label: 'Nice to have' },
] as const;

export const PRIVACY = [
  { id: 'public', label: 'Public', hint: 'Anyone can find it by searching your name.' },
  { id: 'unlisted', label: 'Link only', hint: 'Only people you send the link to can open it. It never appears in search.' },
  { id: 'private', label: 'Private', hint: 'Guests need the link and a short code you give them.' },
] as const;

/** Order lifecycle. Transitions are enforced in services/orders.ts. */
export const ORDER_STATUS = {
  gift_selected: { label: 'Gift selected', guest: 'Payment started' },
  awaiting_contributions: { label: 'Awaiting contributions', guest: 'Collecting contributions' },
  fully_funded: { label: 'Fully funded', guest: 'Fully funded' },
  awaiting_retailer: { label: 'Awaiting retailer', guest: 'Shop is confirming stock' },
  placed: { label: 'Order placed', guest: 'Order confirmed by the shop' },
  dispatched: { label: 'Dispatched', guest: 'On its way' },
  delivered: { label: 'Delivered', guest: 'Delivered' },
  cancelled: { label: 'Cancelled', guest: 'Cancelled, refund due' },
  refunded: { label: 'Refunded', guest: 'Refunded' },
} as const;
export type OrderStatus = keyof typeof ORDER_STATUS;

export const PAY_METHODS = [
  { id: 'momo', label: 'MTN MoMo', needsPhone: true },
  { id: 'airtel', label: 'Airtel Money', needsPhone: true },
  { id: 'card', label: 'Bank card', needsPhone: false },
] as const;

export const MIN_CONTRIBUTION = 2000;
export const HOLD_MINUTES = 15;
export const DEFAULT_COMMISSION_BPS = 500;

/** RWF has no minor unit: every amount in the system is a whole number of francs. */
export const num = (n: number) => Math.round(n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',');
export const rwf = (n: number) => `${num(n)} RWF`;
export const pct = (bps: number) => `${bps / 100}%`;
export const commissionOn = (amount: number, bps: number) => Math.round((amount * bps) / 10000);
