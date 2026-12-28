/** Vocabulary shared by server and client: statuses, labels, money. No I/O here. */
export const OCCASIONS = [
  { id: 'wedding', label: 'Wedding', plural: 'Weddings', cover: 'wedding', prompt: 'Aline & Eric’s wedding' },
  { id: 'birthday', label: 'Birthday', plural: 'Birthdays', cover: 'birthday', prompt: 'Keza turns 30' },
  { id: 'baby', label: 'Baby shower', plural: 'Baby showers', cover: 'baby', prompt: 'Welcoming Baby Uwase' },
  {
    id: 'home',
    label: 'Housewarming',
    plural: 'Housewarmings',
    cover: 'home',
    prompt: 'Our first home in Kacyiru',
  },
  {
    id: 'graduation',
    label: 'Graduation',
    plural: 'Graduations',
    cover: 'graduation',
    prompt: 'Patrick’s graduation',
  },
  {
    id: 'anniversary',
    label: 'Anniversary',
    plural: 'Anniversaries',
    cover: 'wedding',
    prompt: 'Ten years together',
  },
  {
    id: 'milestone',
    label: 'Personal milestone',
    plural: 'Personal milestones',
    cover: 'graduation',
    prompt: 'Keza’s fellowship year',
  },
  {
    id: 'festive',
    label: 'Christmas & holidays',
    plural: 'Christmas & holidays',
    cover: 'festive',
    prompt: 'Christmas with the Mugishas',
  },
  {
    id: 'wishlist',
    label: 'Personal wishlist',
    plural: 'Wishlists',
    cover: 'shelf',
    prompt: 'Things I’m wishing for',
  },
  {
    id: 'other',
    label: 'Something else',
    plural: 'Other occasions',
    cover: 'hero',
    prompt: 'Give it a name',
  },
] as const;
export type OccasionId = (typeof OCCASIONS)[number]['id'];
export const occasion = (id: string) =>
  OCCASIONS.find((o) => o.id === id) ?? OCCASIONS[OCCASIONS.length - 1]!;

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
  {
    id: 'unlisted',
    label: 'Link only',
    hint: 'Only people you send the link to can open it. It never appears in search.',
  },
  { id: 'private', label: 'Private', hint: 'Guests need the link and a short code you give them.' },
] as const;

/** A goal is money towards something a shop can't deliver. Each kind has its own picture, example and typical payee. */
export const GOAL_KINDS = [
  {
    id: 'travel',
    label: 'Travel',
    image: '/img/s/journey.jpg',
    title: 'My flight to the fellowship in Accra',
    why: 'I’ve been accepted. The programme covers my stay, but not getting there.',
    payee: 'Airline or travel agency',
  },
  {
    id: 'study',
    label: 'Education',
    image: '/img/s/study.jpg',
    title: 'My final year of tuition',
    why: 'One more year and I qualify as a nurse.',
    payee: 'School or university',
  },
  {
    id: 'business',
    label: 'Starting a business',
    image: '/img/s/business.jpg',
    title: 'Sewing machines for my tailoring shop',
    why: 'I have the space and my first customers. Now I need the machines.',
    payee: 'Supplier or landlord',
  },
  {
    id: 'home',
    label: 'Moving home',
    image: '/img/s/moving.jpg',
    title: 'Our move to Musanze',
    why: 'A new job, a new town and a van to hire.',
    payee: 'Mover or landlord',
  },
  {
    id: 'honeymoon',
    label: 'Honeymoon',
    image: '/img/s/honeymoon.jpg',
    title: 'Four nights by Lake Kivu',
    why: 'Our first proper holiday together.',
    payee: 'Hotel or travel agency',
  },
  {
    id: 'celebration',
    label: 'Celebration',
    image: '/img/s/birthday.jpg',
    title: 'A graduation lunch for the family',
    why: 'They all helped me get here, and I’d like to feed them.',
    payee: 'Venue or caterer',
  },
  {
    id: 'other',
    label: 'Something else',
    image: '/img/s/hero.jpg',
    title: 'Give it a name',
    why: 'Tell people what it would mean to you.',
    payee: 'Who should be paid',
  },
] as const;
export const goalKind = (id: string) =>
  GOAL_KINDS.find((g) => g.id === id) ?? GOAL_KINDS[GOAL_KINDS.length - 1]!;
export const GOAL_VISIBILITY = [
  { id: 'public', label: 'On my registry', hint: 'Everyone who can open your registry sees it.' },
  {
    id: 'private',
    label: 'Only people I send it to',
    hint: 'It stays off your registry. You share its own link.',
  },
] as const;
/** What a giver allows if plans change. Chosen by them, never assumed: see services/allocations.ts. */
export type Preference = 'flexible' | 'specific';
/** Our own pictures, offered to anyone who has no photo to hand. */
export const PICTURES = [
  'wedding',
  'birthday',
  'baby',
  'home',
  'graduation',
  'festive',
  'journey',
  'study',
  'business',
  'moving',
  'honeymoon',
  'shelf',
  'hero',
].map((n) => `/img/s/${n}.jpg`);
/** Where a photo is centred, in percent, and how far it is zoomed: "x y zoom". */
export const CENTRE = '50 50 1';

/** Order lifecycle. Transitions are enforced in services/orders.ts. */
export const ORDER_STATUS = {
  gift_selected: { label: 'Payment started', guest: 'Payment started' },
  awaiting_contributions: { label: 'Still collecting', guest: 'Collecting contributions' },
  fully_funded: { label: 'Fully funded', guest: 'Fully funded' },
  awaiting_retailer: { label: 'Waiting for the shop', guest: 'Shop is confirming stock' },
  placed: { label: 'Shop is preparing it', guest: 'Order confirmed by the shop' },
  dispatched: { label: 'On its way', guest: 'On its way' },
  delivered: { label: 'Delivered', guest: 'Delivered' },
  cancelled: { label: 'Cancelled', guest: 'Cancelled' },
  refunded: { label: 'Refunded', guest: 'Refunded' },
} as const;
export type OrderStatus = keyof typeof ORDER_STATUS;

export const PAY_METHODS = [
  { id: 'momo', label: 'MTN MoMo', needsPhone: true },
  { id: 'airtel', label: 'Airtel Money', needsPhone: true },
  { id: 'card', label: 'Bank card', needsPhone: false },
] as const;

export const MIN_CONTRIBUTION = 500;
/** Goals take small amounts too, down to what is sensible for a mobile money payment. */
export const MIN_GOAL_CONTRIBUTION = 500;
/** A few round amounts that make sense for what's left: 5,000 is a good part of a basket, and 50,000 of a fridge. */
export const partAmounts = (left: number, n = 3) =>
  [500, 1000, 2000, 5000, 10000, 20000, 50000].filter((x) => x <= left * 0.6).slice(-n);
/** A shared gift that's still short this long after the event, or after the first person gave when there's no date, is refunded. */
export const SETTLE_DAYS = 30,
  SETTLE_DAYS_NO_DATE = 90;
/** Below this, a gift that guests buy themselves isn't worth collecting for. */
export const MIN_POT = 1000;
/** The four kinds of thing a registry can hold. Said the same way everywhere, because each is given differently. */
export const SOURCES = {
  partner: { label: 'From an Impano shop', short: 'Impano shop', how: 'Pay here. The shop delivers it.' },
  external: { label: 'From another website', short: 'Another website', how: 'You buy it there yourself.' },
  custom: { label: 'Their own request', short: 'Own request', how: 'You find it and buy it yourself.' },
  goal: { label: 'A goal', short: 'Goal', how: 'Give any amount towards it.' },
} as const;
export const MAX_GOALS = 10;
/** How long someone has to answer before we treat silence as "no". */
export const CONSENT_DAYS = 14;
/** How long flexible money may wait without a purpose before it is refunded. */
export const WAITING_DAYS = 30;
export const HOLD_MINUTES = 15;
export const DEFAULT_COMMISSION_BPS = 500;

/** RWF has no minor unit: every amount in the system is a whole number of francs. */
export const num = (n: number) =>
  Math.round(n)
    .toString()
    .replace(/\B(?=(\d{3})+(?!\d))/g, ',');
export const rwf = (n: number) => `${num(n)} RWF`;
export const pct = (bps: number) => `${bps / 100}%`;
export const commissionOn = (amount: number, bps: number) => Math.round((amount * bps) / 10000);
