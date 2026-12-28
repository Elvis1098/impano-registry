/** Demonstration data. Every person, shop and price is invented; everything goes through the real services so the books balance. */
import { DEFAULT_COMMISSION_BPS } from '../shared/domain';
import { type Env, iso, rid } from './core/env';
import { hashPassword } from './core/crypto';
import { type MoveRequest, moveMoney, planMove } from './services/allocations';
import { applyPaymentEvent, startGift, startGoalGift } from './services/gifting';
import { addGoal, syncPot, decidePayout, postUpdate, requestPayout } from './services/goals';
import { recordPayout } from './services/ledger';
import { fulfil, cancelOrder } from './services/orders';
import { notifyAdmins } from './services/notify';
export const DEMO_PASSWORD = 'impano-demo';
export const DEMO_LOGINS = {
  customer: 'aline@impano.example',
  retailer: 'shop@impano.example',
  admin: 'admin@impano.example',
};

export async function seedBase(e: Env) {
  if (!e.db.get('SELECT 1 FROM commission_rules'))
    e.db.run(
      'INSERT INTO commission_rules VALUES (?,NULL,NULL,?,?)',
      `cr_${rid()}`,
      DEFAULT_COMMISSION_BPS,
      iso(e),
    );
}
export async function seedDemo(e: Env) {
  await seedBase(e);
  const real = e.clock.now();
  let at = real;
  const clock = e.clock.now;
  e.clock.now = () => at;
  const day = (n: number, h = 10) => {
    at = real - n * 864e5 + (h - 10) * 36e5;
    if (at > real) at = real - 6e4;
  };
  const hash = await hashPassword(DEMO_PASSWORD);
  let ph = 100;
  const user = (role: string, name: string, email: string, retailer: string | null = null) => {
    const id = `us_${rid()}`;
    e.db.run(
      'INSERT INTO users (id,role,name,email,phone,password_hash,retailer_id,created_at) VALUES (?,?,?,?,?,?,?,?)',
      id,
      role,
      name,
      email,
      `+250788000${ph++}`,
      hash,
      retailer,
      iso(e),
    );
    return id;
  };
  day(120);
  user('admin', 'Impano Operations', DEMO_LOGINS.admin);
  const shop = (
    slug: string,
    name: string,
    tagline: string,
    location: string,
    contact: string,
    note: string,
    status = 'active',
  ) => {
    const id = `rt_${rid()}`;
    e.db.run(
      'INSERT INTO retailers VALUES (?,?,?,?,?,?,?,?,?,?,?)',
      id,
      slug,
      name,
      tagline,
      location,
      contact,
      `+250788000${ph++}`,
      `${slug}@impano.example`,
      note,
      status,
      iso(e),
    );
    return id;
  };
  const S = {
    umucyo: shop(
      'umucyo',
      'Umucyo Appliances',
      'Fridges, cookers and everything with a plug',
      'Nyarugenge, Kigali',
      'Innocent Habimana',
      'Free delivery and installation in Kigali',
    ),
    inzu: shop(
      'inzu',
      'Inzu & Co.',
      'Furniture and homeware',
      'Kimihurura, Kigali',
      'Sandrine Umutoni',
      'Free delivery in Kigali, 2 to 4 days',
    ),
    agaseke: shop(
      'agaseke',
      'Agaseke Makers',
      'A cooperative of weavers and painters',
      'Huye',
      'Béatrice Nyirahabimana',
      'Delivery across Rwanda, 3 to 6 days',
    ),
    nyota: shop(
      'nyota',
      'Nyota Kids',
      'For the first five years',
      'Remera, Kigali',
      'Yvette Ishimwe',
      'Free delivery in Kigali, next day',
    ),
    volt: shop(
      'volt',
      'Volt & Voyage',
      'Tech and travel',
      'Kacyiru, Kigali',
      'Fabrice Nkurunziza',
      'Free delivery in Kigali, next day',
    ),
  };
  user('retailer', 'Innocent Habimana', DEMO_LOGINS.retailer, S.umucyo);
  user('retailer', 'Sandrine Umutoni', 'inzu@impano.example', S.inzu);
  user('retailer', 'Béatrice Nyirahabimana', 'agaseke@impano.example', S.agaseke);
  user('retailer', 'Yvette Ishimwe', 'nyota@impano.example', S.nyota);
  user('retailer', 'Fabrice Nkurunziza', 'volt@impano.example', S.volt);
  e.db.run('INSERT INTO commission_rules VALUES (?,?,NULL,?,?)', `cr_${rid()}`, S.agaseke, 300, iso(e));
  const P: Record<string, string> = {};
  const prod = (
    k: string,
    s: string,
    name: string,
    cat: string,
    price: number,
    stock: number,
    desc: string,
  ) => {
    P[k] = `pr_${rid()}`;
    e.db.run(
      'INSERT INTO products VALUES (?,?,?,?,?,?,?,?,?,?,?)',
      P[k]!,
      s,
      name,
      desc,
      cat,
      price,
      stock,
      `/img/p/${k}.jpg`,
      'active',
      iso(e),
      iso(e),
    );
  };
  prod(
    'fridge',
    S.umucyo,
    'Double-door fridge, 260 L',
    'appliances',
    850000,
    6,
    'Frost-free fridge and freezer with a reversible door and adjustable glass shelves. Uses little power and holds its cold through short outages. Two-year warranty.',
  );
  prod(
    'washer',
    S.umucyo,
    'Front-load washing machine, 7 kg',
    'appliances',
    520000,
    5,
    'Fifteen programmes, including a 30-minute quick wash. Quiet enough for an apartment. Two-year warranty.',
  );
  prod(
    'cooker',
    S.umucyo,
    'Four-burner gas cooker with oven',
    'appliances',
    385000,
    4,
    'Stainless steel with cast-iron supports and a full-size gas oven. Regulator included; gas cylinder not included.',
  );
  prod(
    'tv',
    S.umucyo,
    '55-inch 4K smart TV',
    'appliances',
    640000,
    7,
    'Sharp 4K picture with built-in streaming apps and three HDMI ports. Wall bracket included.',
  );
  prod(
    'microwave',
    S.umucyo,
    'Microwave oven, 23 L',
    'appliances',
    118000,
    12,
    'Eight automatic programmes, defrost and a child lock.',
  );
  prod(
    'airfryer',
    S.umucyo,
    'Air fryer, 5.5 L',
    'appliances',
    98000,
    3,
    'Crisp chips and chicken with a spoonful of oil. Feeds four. The basket goes in the dishwasher.',
  );
  prod(
    'blender',
    S.umucyo,
    'Glass-jug blender, 1.5 L',
    'kitchen',
    65000,
    14,
    'A 700 W motor for juice, soup and smoothies, with a heavy glass jug.',
  );
  prod(
    'kettle',
    S.umucyo,
    'Gooseneck kettle, 1 L',
    'kitchen',
    38000,
    18,
    'Slow, steady pour for coffee and tea. Switches itself off.',
  );
  prod(
    'pots',
    S.inzu,
    'Stainless steel pots, set of 3',
    'kitchen',
    145000,
    9,
    'Three heavy-based pots with lids, for gas, electric and induction.',
  );
  prod(
    'dinner',
    S.inzu,
    'Stoneware dinner set, 14 pieces',
    'kitchen',
    96000,
    11,
    'Five dinner plates, four side plates, three bowls and two mugs in ivory and sage.',
  );
  prod(
    'glasses',
    S.inzu,
    'Hand-blown tumblers, set of 5',
    'kitchen',
    28000,
    20,
    'Clear and amber glass, each one slightly different.',
  );
  prod(
    'linen',
    S.inzu,
    'Cotton bedding set, queen',
    'bedroom',
    85000,
    13,
    'Duvet cover, two fitted sheets and pillowcases in washed cotton.',
  );
  prod(
    'towels',
    S.inzu,
    'Bath towel set, 6 pieces',
    'bedroom',
    42000,
    16,
    'Four bath towels and two hand towels. Thick, soft and quick to dry.',
  );
  prod(
    'lamp',
    S.inzu,
    'Terracotta table lamp',
    'living',
    54000,
    8,
    'Hand-thrown base with a cotton shade. Bulb included.',
  );
  prod(
    'armchair',
    S.inzu,
    'Reading armchair',
    'living',
    285000,
    4,
    'Solid wood frame with deep cushions in forest-green wool blend. Covers unzip for washing.',
  );
  prod(
    'coffeetable',
    S.inzu,
    'Round oak coffee table',
    'living',
    190000,
    5,
    'Solid oak top, 90 cm across, on three turned legs.',
  );
  prod(
    'mirror',
    S.inzu,
    'Round brass mirror',
    'living',
    68000,
    7,
    'Sixty centimetres across with a slim brass frame. Fixings included.',
  );
  prod('vase', S.inzu, 'Ceramic vase pair', 'living', 30000, 10, 'One tall, one small, with dried grasses.');
  prod(
    'basket',
    S.agaseke,
    'Agaseke peace basket',
    'craft',
    35000,
    22,
    'Woven by hand from sisal and sweetgrass over about three weeks. Traditionally given filled, to wish a home plenty.',
  );
  prod(
    'imigongo',
    S.agaseke,
    'Imigongo panel, 60 cm',
    'craft',
    75000,
    6,
    'Raised geometric relief, shaped and painted by hand in the style that began in Nyakarambi. Framed and ready to hang.',
  );
  prod(
    'rug',
    S.agaseke,
    'Imigongo-pattern wool rug',
    'craft',
    165000,
    3,
    'Woven wool, 170 × 120 cm, with a hand-knotted fringe.',
  );
  prod(
    'coffee',
    S.agaseke,
    'Pour-over coffee set',
    'craft',
    46000,
    15,
    'Glass brewer, a clay cup and two bags of washed Arabica from the hills above Lake Kivu.',
  );
  prod(
    'cot',
    S.nyota,
    'Beech cot with mattress',
    'baby',
    210000,
    5,
    'Three base heights, and one side lifts off when they’re ready to climb out by themselves. From birth to about three years.',
  );
  prod(
    'highchair',
    S.nyota,
    'Wooden high chair',
    'baby',
    92000,
    6,
    'Wipe-clean cushion, a tray that lifts off and a five-point harness.',
  );
  prod(
    'babyblanket',
    S.nyota,
    'Knitted blankets and bear',
    'baby',
    34000,
    17,
    'Two striped cotton blankets and a small, very huggable bear.',
  );
  prod(
    'rings',
    S.nyota,
    'Wooden stacking toy',
    'baby',
    18000,
    25,
    'Five rings and three blocks, painted with water-based colour. For six months and up.',
  );
  prod(
    'headphones',
    S.volt,
    'Wireless over-ear headphones',
    'tech',
    89000,
    10,
    'Noise cancelling, with 40 hours on a charge.',
  );
  prod(
    'laptop',
    S.volt,
    '14-inch laptop, 16 GB',
    'tech',
    780000,
    4,
    'Light, quick and good for a full day of lectures. 512 GB storage. One-year warranty.',
  );
  prod('suitcase', S.volt, 'Cabin suitcase', 'tech', 110000, 9, 'Hard shell, four silent wheels and a lock.');

  const reg = (
    owner: string,
    o: {
      slug: string;
      occasion: string;
      title: string;
      hosts: string;
      story: string;
      inDays: number;
      cover: string;
      privacy?: string;
      code?: string;
      area?: string;
      views: number;
      shares: number;
      status?: string;
    },
  ) => {
    const id = `rg_${rid()}`,
      d = new Date(real + o.inDays * 864e5).toISOString().slice(0, 10);
    e.db.run(
      'INSERT INTO registries (id,slug,owner_id,occasion,title,hosts,story,event_date,cover,privacy,access_code,status,delivery_name,delivery_phone,delivery_area,delivery_notes,views,shares,any_amount,show_owner,created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,1,1,?)',
      id,
      o.slug,
      owner,
      o.occasion,
      o.title,
      o.hosts,
      o.story,
      d,
      `/img/s/${o.cover}.jpg`,
      o.privacy ?? 'public',
      o.code ?? null,
      o.status ?? 'active',
      o.area ? o.hosts : '',
      o.area ? '+250788000199' : '',
      o.area ?? '',
      o.area ? 'Call on arrival' : '',
      o.views,
      o.shares,
      iso(e),
    );
    return id;
  };
  const item = (
    r: string,
    k: string,
    o: { pri?: string; group?: boolean; qty?: number; note?: string } = {},
  ) => {
    const id = `it_${rid()}`,
      p = e.db.get(
        'SELECT p.*, t.name seller FROM products p JOIN retailers t ON t.id=p.retailer_id WHERE p.id=?',
        P[k]!,
      )!;
    e.db.run(
      'INSERT INTO registry_items (id,registry_id,source,product_id,name,image,price,seller,qty,priority,group_enabled,note,position,created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)',
      id,
      r,
      'partner',
      p.id,
      p.name,
      p.image,
      p.price,
      p.seller,
      o.qty ?? 1,
      o.pri ?? 'love',
      o.group === false ? 0 : 1,
      o.note ?? '',
      0,
      iso(e),
    );
    return id;
  };
  const ext = (r: string, name: string, price: number, url: string, seller: string, note = '') => {
    const id = `it_${rid()}`;
    e.db.run(
      "INSERT INTO registry_items (id,registry_id,source,name,price,url,seller,priority,note,created_at) VALUES (?,?,'external',?,?,?,?,'nice',?,?)",
      id,
      r,
      name,
      price,
      url,
      seller,
      note,
      iso(e),
    );
    return id;
  };
  /** Something no shop here sells, as its owner describes it. */
  const own = (
    r: string,
    name: string,
    o: {
      about: string;
      price?: number;
      seller?: string;
      note?: string;
      pic?: string;
      group?: boolean;
      pri?: string;
    },
  ) => {
    const id = `it_${rid()}`,
      image = o.pic ? `/img/p/${o.pic}.jpg` : '',
      pot = syncPot(e, r, {
        goalId: null,
        name,
        image,
        imagePos: '50 50 1',
        total: o.price ?? 0,
        on: !!o.group,
      });
    e.db.run(
      "INSERT INTO registry_items (id,registry_id,source,name,about,image,price,seller,priority,goal_id,note,created_at) VALUES (?,?,'custom',?,?,?,?,?,?,?,?,?)",
      id,
      r,
      name,
      o.about,
      image,
      o.price ?? 0,
      o.seller ?? '',
      o.pri ?? 'love',
      pot,
      o.note ?? '',
      iso(e),
    );
    return id;
  };
  const give = async (
    r: string,
    it: string,
    name: string,
    d: number,
    o: {
      amount?: number;
      msg?: string;
      anon?: boolean;
      method?: string;
      outcome?: 'failed';
      thanked?: boolean;
      pref?: 'flexible' | 'specific';
    } = {},
  ) => {
    day(d);
    const g = e.db.get('SELECT * FROM registries WHERE id=?', r)!;
    const x = await (it.startsWith('gl_') ? startGoalGift : startGift)(e, g, it, {
      preference: o.pref ?? (o.amount ? 'flexible' : 'specific'),
      reach: `+2507880003${String(ph).slice(-2)}`,
      amount: o.amount,
      qty: 1,
      name,
      contact: o.anon ? '' : `+2507880002${String(ph++).slice(-2)}`,
      anonymous: !!o.anon,
      message: o.msg ?? '',
      method: o.method ?? 'momo',
      phone: o.method === 'card' ? '' : '+250788000321',
    });
    at += 9e4;
    applyPaymentEvent(e, {
      eventId: `seed_${rid()}`,
      providerRef: x.providerRef,
      type: o.outcome ?? 'succeeded',
      reason: o.outcome && 'Not enough balance',
    });
    if (o.thanked) e.db.run('UPDATE contributions SET thanked_at=? WHERE token=?', iso(e), x.token);
  };
  const NOTES = { accept: '', dispatch: 'With our own driver', deliver: '' };
  const ship = (it: string, d: number, ...steps: (keyof typeof NOTES)[]) => {
    const o = e.db.get(
      "SELECT o.*, t.name shop FROM orders o JOIN retailers t ON t.id=o.retailer_id WHERE item_id=? AND o.status IN ('awaiting_retailer','placed','dispatched') ORDER BY o.created_at DESC",
      it,
    )!;
    steps.forEach((s, i) => {
      day(d - i, 14);
      fulfil(e, o.retailer_id, o.id, s, NOTES[s], `shop:${o.shop}`);
    });
  };
  const all = ['accept', 'dispatch', 'deliver'] as const;

  const goal = (
    r: string,
    kind: string,
    title: string,
    why: string,
    target: number,
    inDays: number | null,
    o: { private?: boolean } = {},
  ) =>
    addGoal(e, r, {
      kind,
      title,
      why,
      target,
      deadline: inDays === null ? '' : new Date(real + inDays * 864e5).toISOString().slice(0, 10),
      image: '',
      imagePos: '50 50 1',
      visibility: o.private ? 'private' : 'public',
    });
  const move = (r: string, owner: string, m: MoveRequest) => {
    const g = e.db.get('SELECT * FROM registries WHERE id=?', r)!;
    moveMoney(e, g, m, planMove(e, g, m).stamp, owner);
  };

  // --- finished celebrations, so shops and admin have history -----------------
  day(74);
  const u1 = user('customer', 'Grace Mutesi', 'grace@impano.example');
  const g1 = reg(u1, {
    slug: 'grace-and-olivier',
    occasion: 'wedding',
    title: 'Grace & Olivier',
    hosts: 'Grace & Olivier',
    story: 'Thank you for helping us start our home.',
    inDays: -30,
    cover: 'wedding',
    area: 'Kibagabaga, Kigali',
    views: 412,
    shares: 38,
  });
  const a1 = item(g1, 'washer', { pri: 'most' }),
    a2 = item(g1, 'dinner'),
    a3 = item(g1, 'linen'),
    a4 = item(g1, 'basket'),
    a5 = item(g1, 'tv');
  await give(g1, a2, 'Jeanne d’Arc', 66, { msg: 'For many dinners together.', thanked: true });
  ship(a2, 65, ...all);
  await give(g1, a1, 'Bosco & Family', 64, { amount: 220000, thanked: true });
  await give(g1, a1, 'Colleagues at work', 60, {
    amount: 300000,
    msg: 'From all of us on the third floor.',
    thanked: true,
  });
  ship(a1, 58, ...all);
  await give(g1, a3, 'Chantal', 55, { thanked: true });
  ship(a3, 54, ...all);
  await give(g1, a4, 'Mama Olivier', 47, { thanked: true });
  ship(a4, 45, ...all);
  await give(g1, a5, 'Uncle Vincent', 43, { amount: 400000, method: 'card', thanked: true });
  await give(g1, a5, 'Diane', 41, { amount: 240000 });
  ship(a5, 39, ...all);
  day(52);
  const u2 = user('customer', 'Patrick Nshuti', 'patrick@impano.example');
  const g2 = reg(u2, {
    slug: 'patricks-graduation',
    occasion: 'graduation',
    title: 'Patrick’s graduation',
    hosts: 'Patrick',
    story: 'Four years of engineering, done. These would help with what comes next.',
    inDays: -18,
    cover: 'graduation',
    area: 'Gikondo, Kigali',
    views: 187,
    shares: 14,
  });
  const b1 = item(g2, 'laptop', { pri: 'most', note: 'Mine has done four years and it shows.' }),
    b2 = item(g2, 'headphones'),
    b3 = item(g2, 'suitcase');
  for (const [n, a, d, m] of [
    ['Papa & Maman', 400000, 36, 'We are so proud of you.'],
    ['Aunt Rose', 150000, 34, ''],
    ['The study group', 130000, 31, 'You still owe us notes.'],
    ['Emmanuel', 100000, 29, 'Congratulations, engineer!'],
  ] as const)
    await give(g2, b1, n, d, { amount: a, msg: m, thanked: true });
  ship(b1, 27, ...all);
  await give(g2, b2, 'Solange', 25, { msg: 'For the bus to Musanze.' });
  ship(b2, 24, ...all);
  await give(g2, b3, 'Kevin', 22, { amount: 40000 });
  day(40);
  const bg = goal(
    g2,
    'study',
    'My engineering licence',
    'I’ve finished the degree. Registering as an engineer means two exams and a fee, and then I can sign my own drawings.',
    250000,
    null,
  );
  await give(g2, bg, 'Aunt Rose', 33, { amount: 100000, thanked: true });
  await give(g2, bg, 'Yves', 30, { amount: 70000, msg: 'Build us something that lasts.' });
  await give(g2, bg, 'Old classmates', 28, { amount: 80000, pref: 'specific' });
  day(26);
  const bp = requestPayout(e, e.db.get('SELECT * FROM registries WHERE id=?', g2)!, bg, {
    amount: 250000,
    payee: 'Engineering examinations office',
    purpose: 'Two exams and registration',
    evidence: 'Invoice EX-1180',
  });
  day(25);
  decidePayout(e, bp, 'approve', '');
  day(24);
  decidePayout(e, bp, 'paid', 'TRANSFER-2040');
  day(24, 16);
  for (const s of [S.inzu, S.agaseke]) recordPayout(e, s, `TRANSFER-${s === S.inzu ? 2041 : 2042}`);

  // --- live registries --------------------------------------------------------
  day(26);
  const aline = user('customer', 'Aline Uwimana', DEMO_LOGINS.customer);
  const w = reg(aline, {
    slug: 'aline-and-eric',
    occasion: 'wedding',
    title: 'Aline & Eric',
    hosts: 'Aline & Eric',
    story:
      'We’re getting married in Kigali and moving into our first place together. Having you with us is the real gift. If you’d like to help us fill the house as well, these are the things we’d use every day.',
    inDays: 39,
    cover: 'wedding',
    area: 'KG 11 Ave, Kimironko, Kigali',
    views: 268,
    shares: 23,
  });
  const w1 = item(w, 'fridge', { pri: 'most', note: 'The big one. Every bit helps.' }),
    w2 = item(w, 'washer', { pri: 'most' }),
    w3 = item(w, 'pots', { pri: 'most' });
  item(w, 'armchair', { note: 'Eric has already chosen its corner.' });
  const w5 = item(w, 'dinner'),
    w6 = item(w, 'microwave');
  const w7 = item(w, 'linen'),
    w8 = item(w, 'imigongo');
  const w9 = item(w, 'glasses', { qty: 2, note: 'We’d love two sets.' });
  item(w, 'basket', { pri: 'nice' });
  item(w, 'lamp', { pri: 'nice' });
  item(w, 'laptop', { note: 'One between us, while Eric finishes his master’s.' });
  const w12 = goal(
    w,
    'honeymoon',
    'Four nights by Lake Kivu',
    'We haven’t had a holiday together yet. Four nights in Karongi, a boat out to the islands, and no wedding planning.',
    600000,
    45,
  );
  ext(
    w,
    'Cast-iron casserole, 26 cm',
    74000,
    'https://www.amazon.com/s?k=cast+iron+casserole+26cm',
    'amazon.com',
    'Any deep colour is lovely.',
  );
  const w13 = own(w, 'Carved igisoro board', {
    about:
      'Four rows of eight, carved from one piece of jacaranda, with real igisoro seeds. The kind Eric’s grandfather had.',
    price: 45000,
    seller: 'the carvers at Huye craft market',
    note: 'Ask for Jean Bosco. He keeps the good ones at the back.',
    pic: 'igisoro',
    group: true,
  });
  await give(w, w1, 'Uncle Théogène', 21, {
    amount: 200000,
    msg: 'May your home always have room for one more.',
    thanked: true,
  });
  await give(w, w3, 'Clarisse', 19, { msg: 'So you have no excuse not to invite us.', thanked: true });
  ship(w3, 18, ...all);
  await give(w, w1, 'Eric’s team at work', 15, {
    amount: 300000,
    msg: 'From all nine of us. Congratulations!',
  });
  await give(w, w5, 'Marie-Louise', 13, { msg: 'With all my love to you both.' });
  ship(w5, 5, 'accept', 'dispatch');
  await give(w, w1, 'Divine', 9, { amount: 100000, pref: 'specific' });
  await give(w, w2, 'The Kagabo family', 8, { amount: 150000, msg: 'We can’t wait to dance.' });
  await give(w, w9, 'Samuel', 7);
  ship(w9, 6, 'accept');
  await give(w, w1, 'Someone who loves you', 4, {
    amount: 50000,
    anon: true,
    pref: 'specific',
    msg: 'Be good to each other.',
  });
  await give(w, w2, 'Hervé', 3, { amount: 30000, method: 'airtel' });
  await give(w, w6, 'Josiane & Paul', 1, { msg: 'For the nights nobody wants to cook.' });
  await give(w, w7, 'Ange', 10, { amount: 15000 });
  await give(w, w7, 'Claudine', 5, { amount: 10000, msg: 'It’s not much, but it comes with a big hug.' });
  await give(w, w8, 'Your neighbours', 2, { amount: 45000, msg: 'So the new place feels like home.' });
  await give(w, w13, 'Grandpa Silas', 7, { amount: 10000, msg: 'Eric still owes me three games.' });
  await give(w, w13, 'Fabrice', 2, { amount: 5000 });
  e.db.run(
    "UPDATE registries SET handover='Bring it to the wedding, or leave it with Eric’s sister at her salon in Remera.' WHERE id=?",
    w,
  );
  await give(w, w12, 'Eric’s aunties', 11, { amount: 150000, msg: 'Send us a photo of the lake.' });
  await give(w, w12, 'Solange', 6, { amount: 60000, pref: 'specific', msg: 'For one very good dinner.' });
  day(12);
  const m = reg(aline, {
    slug: 'mamas-sixtieth',
    occasion: 'birthday',
    title: 'Mama’s sixtieth',
    hosts: 'The Uwimana children',
    story: 'She doesn’t know about this yet, so please don’t mention it to her.',
    inDays: 61,
    cover: 'birthday',
    privacy: 'private',
    code: 'MAMA60',
    views: 19,
    shares: 6,
  });
  const m1 = item(m, 'cooker', { pri: 'most', note: 'Hers is older than Eric.' });
  item(m, 'towels');
  item(m, 'coffee');
  await give(m, m1, 'Aline', 11, { amount: 100000 });
  await give(m, m1, 'Thierry', 10, { amount: 80000 });

  day(24);
  const f = reg(aline, {
    slug: 'alines-fellowship',
    occasion: 'milestone',
    title: 'Aline’s fellowship in Accra',
    hosts: 'Aline',
    story:
      'I’ve been given a place on a six-month public health fellowship. My studies are covered. Getting there isn’t, and a few of you have asked how you could help.',
    inDays: 74,
    cover: 'graduation',
    area: 'KG 11 Ave, Kimironko, Kigali',
    views: 131,
    shares: 17,
  });
  const f1 = goal(
      f,
      'travel',
      'My flight to Accra',
      'A return ticket from Kigali, with one suitcase. I need to book it six weeks before I leave.',
      1000000,
      32,
    ),
    f2 = goal(
      f,
      'home',
      'A room for the first month',
      'My stipend arrives at the end of the first month, so I need a room until then.',
      400000,
      60,
    ),
    f3 = item(f, 'suitcase');
  item(f, 'headphones', { note: 'For the flight, and for studying in a shared house.' });
  for (const [n, a, d, p, m] of [
    ['Papa', 250000, 22, 'specific', 'Go and learn everything, then come home and teach us.'],
    ['Uncle Théogène', 150000, 19, 'flexible', ''],
    ['My old ward team', 120000, 14, 'flexible', 'We’ve saved your locker.'],
    ['Marie-Louise', 60000, 9, 'specific', 'Window seat!'],
    ['Hervé', 40000, 5, 'flexible', ''],
  ] as const)
    await give(f, f1, n, d, { amount: a, pref: p, msg: m });
  await give(f, f2, 'Clarisse', 8, { amount: 60000, msg: 'Get one with a window.' });
  await give(f, f3, 'Josiane', 12, { amount: 30000 });
  await give(f, f3, 'Samuel', 10, {
    amount: 25000,
    pref: 'specific',
    msg: 'A good suitcase lasts twenty years.',
  });
  day(12, 15);
  postUpdate(e, f, f1, 'My visa came through this morning. It’s really happening.');
  day(2, 9);
  move(f, aline, {
    from: { kind: 'item', id: f3 },
    to: { kind: 'goal', id: f1 },
    amount: 30000,
    ask: true,
    reason: 'My cousin is lending me her suitcase, so the ticket matters more.',
  });

  day(20);
  const u3 = user('customer', 'Keza Ingabire', 'keza@impano.example');
  const k = reg(u3, {
    slug: 'keza-turns-30',
    occasion: 'birthday',
    title: 'Keza turns 30',
    hosts: 'Keza',
    story: 'Dinner at mine, music until the neighbours complain. No presents needed, but a few of you asked.',
    inDays: 16,
    cover: 'birthday',
    area: 'Nyamirambo, Kigali',
    views: 143,
    shares: 11,
  });
  const k1 = item(k, 'headphones', { pri: 'most' }),
    k2 = item(k, 'suitcase', { pri: 'most', note: 'Zanzibar in March!' }),
    k3 = item(k, 'coffee');
  item(k, 'mirror');
  item(k, 'vase', { pri: 'nice' });
  const k6 = item(k, 'airfryer');
  own(k, 'A size 5 football', {
    about: 'For Sunday mornings. Mine has been stitched twice.',
    price: 22000,
    seller: 'the sports shop opposite Nyamirambo stadium',
    note: 'Any colour.',
    pic: 'football',
    group: true,
  });
  own(k, 'Kitenge dress, made to measure', {
    about: 'She has my measurements from last year.',
    seller: 'Mama Claudine, tailor in Biryogo',
    note: 'Blue or yellow. She’ll tell you the price for the cloth you choose.',
    pri: 'nice',
  });
  await give(k, k3, 'Liliane', 14, { msg: 'Happy birthday, coffee snob.' });
  ship(k3, 13, ...all);
  await give(k, k2, 'Yves', 6, { amount: 30000 });
  await give(k, k2, 'Nadine', 5, { amount: 25000, msg: 'Take me with you.' });
  await give(k, k1, 'Kevin', 4, { outcome: 'failed' });
  await give(k, k6, 'The Friday crew', 2, { msg: '30 looks good on you.' });
  ship(k6, 1, 'accept');

  day(17);
  const u4 = user('customer', 'Diane Mukamana', 'diane@impano.example');
  const n = reg(u4, {
    slug: 'welcoming-baby-uwase',
    occasion: 'baby',
    title: 'Welcoming Baby Uwase',
    hosts: 'Diane & Christian',
    story:
      'She’s due in the new year. We’ve borrowed most of what we need, so this is a short list of what’s left.',
    inDays: 27,
    cover: 'baby',
    privacy: 'public',
    area: 'Rebero, Kigali',
    views: 96,
    shares: 9,
  });
  const n1 = item(n, 'cot', { pri: 'most' }),
    n2 = item(n, 'highchair'),
    n3 = item(n, 'babyblanket');
  item(n, 'rings', { pri: 'nice' });
  item(n, 'towels', { pri: 'nice' });
  await give(n, n1, 'Grandma Agnès', 12, { amount: 120000, msg: 'For my first granddaughter.' });
  await give(n, n3, 'Sonia', 10, { msg: 'The bear is called Kamanzi.' });
  ship(n3, 9, ...all);
  await give(n, n1, 'Christian’s sisters', 5, { amount: 90000 });
  await give(n, n2, 'Olive', 3);

  day(15);
  const u5 = user('customer', 'Jean-Paul Ndahiro', 'jeanpaul@impano.example');
  const h = reg(u5, {
    slug: 'the-ndahiros-new-home',
    occasion: 'home',
    title: 'The Ndahiros’ new home',
    hosts: 'Jean-Paul & Solange',
    story:
      'Eleven years of renting, and now a door that’s ours. Come and see it. Bring shoes you can dance in.',
    inDays: 11,
    cover: 'home',
    views: 121,
    shares: 12,
  });
  const h1 = item(h, 'coffeetable', { pri: 'most' }),
    h2 = item(h, 'rug'),
    h3 = item(h, 'lamp');
  item(h, 'mirror');
  item(h, 'basket', { pri: 'nice' });
  const h6 = item(h, 'kettle');
  item(h, 'blender');
  await give(h, h1, 'Innocent', 9, { amount: 90000 });
  await give(h, h1, 'Church choir', 8, { amount: 100000, msg: 'May this house be full of song.' });
  await give(h, h2, 'Pacifique', 6, { amount: 60000 });
  await give(h, h6, 'Yvonne', 5, { amount: 10000 });
  await give(h, h3, 'Alice', 2, { msg: 'Let there be light!' });
  day(14);
  const h9 = goal(
    h,
    'home',
    'The van and two strong men',
    'Eleven years of furniture, one day, and a very steep road.',
    180000,
    null,
  );
  await give(h, h9, 'Solange’s brothers', 9, { amount: 100000, msg: 'We offered to carry it. She said no.' });
  await give(h, h9, 'Neighbours from Gikondo', 4, { amount: 80000 });
  day(1, 9);
  requestPayout(e, e.db.get('SELECT * FROM registries WHERE id=?', h)!, h9, {
    amount: 180000,
    payee: 'Umusozi Movers',
    purpose: 'Van and two movers for one day',
    evidence: 'Quotation 0457',
  });

  // --- things that need someone's attention ----------------------------------
  day(9, 15);
  const nk = e.db.get("SELECT o.id FROM orders o WHERE o.item_id=? AND o.status<>'cancelled'", b3)!;
  e.db.tx(() => cancelOrder(e, nk.id, 'The graduation has passed and the gift wasn’t completed', 'owner'));
  day(3, 15);
  const dd = e.db.get('SELECT o.id FROM orders o WHERE o.item_id=?', w5)!;
  e.db.run(
    'INSERT INTO disputes (id,order_id,opened_by,topic,details,created_at) VALUES (?,?,?,?,?,?)',
    `ds_${rid()}`,
    dd.id,
    'Registry owner: Aline Uwimana',
    'It hasn’t arrived',
    'The shop said Tuesday but nobody called. Could you check with them?',
    iso(e),
  );
  notifyAdmins(e, 'Problem reported on a dinner set', 'It hasn’t arrived', '/admin/disputes');
  day(2);
  const pend = shop(
    'kivu-linen',
    'Kivu Linen House',
    'Bedding and tablecloths, sewn in Rubavu',
    'Rubavu',
    'Aimée Uwera',
    '',
    'pending',
  );
  user('retailer', 'Aimée Uwera', 'kivu@impano.example', pend);
  notifyAdmins(e, 'Kivu Linen House applied to sell', 'Rubavu', '/admin/retailers');
  e.db.run(
    'UPDATE notifications SET read_at=created_at WHERE created_at < ?',
    new Date(real - 5 * 864e5).toISOString(),
  );
  e.clock.now = clock;
}
