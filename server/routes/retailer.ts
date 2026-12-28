import { Hono } from 'hono';
import { z } from 'zod';
import { CATEGORIES } from '../../shared/domain';
import { type Env, type Row, conflict, iso, notFound, rid } from '../core/env';
import { type C, type Vars, body, me, need, phoneOpt, text } from '../core/http';
import { okImage, saveUpload } from '../services/images';
import { fulfil, retryHeld } from '../services/orders';
import { balance, payable } from '../services/ledger';
import { rateFor } from '../services/commission';
const cats = CATEGORIES.map((c) => c.id) as [string, ...string[]];
const productIn = (e: Env) =>
  z.object({
    name: text(120, 'Name the product.'),
    description: text(1000).default(''),
    category: z.enum(cats, { error: 'Choose a category.' }),
    price: z
      .number({ error: 'Enter a price in RWF.' })
      .int('Use whole francs.')
      .min(500, 'Enter at least 500 RWF.')
      .max(500_000_000),
    stock: z
      .number({ error: 'Enter how many you have.' })
      .int()
      .min(0, 'Stock can’t be negative.')
      .max(1_000_000),
    image: z.string().max(3_600_000).refine(okImage(e), 'That image can’t be used.').default(''),
    status: z.enum(['active', 'hidden']).default('active'),
  });
export function retailerRoutes(e: Env) {
  const r = new Hono<Vars>(),
    product = productIn(e);
  r.use('*', need('retailer'));
  const mine = (c: C) => e.db.get('SELECT * FROM retailers WHERE id=?', me(c).retailer_id)!;
  const VISIBLE = "('awaiting_retailer','placed','dispatched','delivered','cancelled','refunded')";
  r.get('/', (c) => {
    const s = mine(c),
      id = s.id,
      month = iso(e).slice(0, 7);
    const n = (sql: string, ...p: any[]) => e.db.get<{ n: number }>(sql, ...p)!.n;
    return c.json({
      shop: {
        id,
        name: s.name,
        tagline: s.tagline,
        location: s.location,
        phone: s.phone,
        email: s.email,
        deliveryNote: s.delivery_note,
        status: s.status,
      },
      toConfirm: n("SELECT count(*) n FROM orders WHERE retailer_id=? AND status='awaiting_retailer'", id),
      toSend: n("SELECT count(*) n FROM orders WHERE retailer_id=? AND status='placed'", id),
      onWay: n("SELECT count(*) n FROM orders WHERE retailer_id=? AND status='dispatched'", id),
      monthSales: n(
        'SELECT coalesce(sum(base),0) n FROM commission_records WHERE retailer_id=? AND created_at LIKE ?',
        id,
        `${month}%`,
      ),
      owed: balance(e, `retailer:${id}`),
      ready: payable(e, id).amount,
      lowStock: e.db.all(
        "SELECT id,name,stock FROM products WHERE retailer_id=? AND status='active' AND stock<=3 ORDER BY stock LIMIT 8",
        id,
      ),
      // Demand signal: gifts people have asked for but nobody has bought yet.
      wanted: e.db.all(
        `SELECT p.id,p.name,p.image,p.stock,count(*) n, sum(p.price*i.qty) value FROM registry_items i JOIN products p ON p.id=i.product_id JOIN registries g ON g.id=i.registry_id WHERE p.retailer_id=? AND i.status='active' AND g.status='active'
        AND NOT EXISTS (SELECT 1 FROM orders o WHERE o.item_id=i.id AND o.status NOT IN ('gift_selected','awaiting_contributions','cancelled','refunded')) GROUP BY p.id ORDER BY n DESC, value DESC LIMIT 5`,
        id,
      ),
      funding: e.db.get(
        "SELECT count(*) n, coalesce(sum(o.total),0) value, coalesce(sum((SELECT sum(amount) FROM allocations a WHERE a.order_id=o.id AND a.status='active')),0) raised FROM orders o WHERE o.retailer_id=? AND o.status='awaiting_contributions'",
        id,
      ),
      weeks: weeks(id),
    });
  });
  const weeks = (id: string) => {
    const now = e.clock.now();
    return Array.from({ length: 8 }, (_, k) => {
      const a = iso(e, -(8 - k) * 7 * 864e5),
        b = new Date(now - (7 - k) * 7 * 864e5).toISOString();
      return {
        from: a,
        to: b,
        sales: e.db.get<{ s: number }>(
          'SELECT coalesce(sum(base),0) s FROM commission_records WHERE retailer_id=? AND created_at>? AND created_at<=?',
          id,
          a,
          b,
        )!.s,
      };
    });
  };
  r.patch('/shop', async (c) => {
    const b = await body(
      c,
      z.object({
        tagline: text(120),
        location: text(120, 'Tell customers where you are.'),
        phone: phoneOpt,
        deliveryNote: text(120),
      }),
    );
    e.db.run(
      'UPDATE retailers SET tagline=?,location=?,phone=?,delivery_note=? WHERE id=?',
      b.tagline,
      b.location,
      b.phone || null,
      b.deliveryNote,
      mine(c).id,
    );
    return c.json({ ok: true });
  });
  r.get('/products', (c) =>
    c.json(
      e.db.all(
        "SELECT p.*, (SELECT count(*) FROM registry_items i WHERE i.product_id=p.id AND i.status='active') wanted FROM products p WHERE retailer_id=? ORDER BY p.status, p.name",
        mine(c).id,
      ),
    ),
  );
  /** People gave towards a gift by this name and description. Once money is in, that's what it stays, whatever the shop's listing says later. */
  const TAKEN =
    "(EXISTS (SELECT 1 FROM allocations a WHERE a.item_id=registry_items.id AND a.status IN ('active','spent')) OR EXISTS (SELECT 1 FROM contributions c WHERE c.item_id=registry_items.id AND c.status='pending') OR EXISTS (SELECT 1 FROM reallocations m WHERE m.to_id=registry_items.id AND m.status='asking'))";
  const relabel = (id: string, was: Row, name: string, image: string) => {
    e.db.run(
      `UPDATE registry_items SET about=? WHERE product_id=? AND status='active' AND about='' AND ${TAKEN}`,
      was.description,
      id,
    );
    e.db.run(
      `UPDATE registry_items SET name=?, image=? WHERE product_id=? AND status='active' AND NOT ${TAKEN}`,
      name,
      image,
      id,
    );
  };
  const insert = (rt: string, b: z.output<typeof product>) => {
    const id = `pr_${rid()}`;
    e.db.run(
      'INSERT INTO products VALUES (?,?,?,?,?,?,?,?,?,?,?)',
      id,
      rt,
      b.name,
      b.description,
      b.category,
      b.price,
      b.stock,
      b.image,
      b.status,
      iso(e),
      iso(e),
    );
    return id;
  };
  r.post('/products', async (c) => {
    const b = await body(c, product);
    return c.json({ id: insert(mine(c).id, b) }, 201);
  });
  r.put('/products/:id', async (c) => {
    const b = await body(c, product.extend({ stockWas: z.number().int().optional() })),
      id = c.req.param('id');
    e.db.tx(() => {
      const was = e.db.get('SELECT * FROM products WHERE id=? AND retailer_id=?', id, mine(c).id);
      if (!was) throw notFound('That product');
      // Some may have sold since the form was opened. If this shop didn't touch the number, neither do we.
      const stock = b.stockWas === b.stock ? was.stock : b.stock;
      relabel(id, was, b.name, b.image);
      if (
        !e.db.run(
          'UPDATE products SET name=?,description=?,category=?,price=?,stock=?,image=?,status=?,updated_at=? WHERE id=? AND retailer_id=?',
          b.name,
          b.description,
          b.category,
          b.price,
          stock,
          b.image,
          b.status,
          iso(e),
          id,
          mine(c).id,
        )
      )
        throw notFound('That product');
      retryHeld(e, 'product_id', id);
    });
    return c.json({ ok: true });
  });
  r.patch('/products/:id/stock', async (c) => {
    const b = await body(c, z.object({ stock: z.number().int().min(0).max(1_000_000) })),
      id = c.req.param('id');
    e.db.tx(() => {
      if (
        !e.db.run(
          'UPDATE products SET stock=?, updated_at=? WHERE id=? AND retailer_id=?',
          b.stock,
          iso(e),
          id,
          mine(c).id,
        )
      )
        throw notFound('That product');
      retryHeld(e, 'product_id', id);
    });
    return c.json({ ok: true });
  });
  /** Catalogue upload. All rows are checked first; either everything is saved or nothing is. */
  r.post('/products/import', async (c) => {
    const b = await body(
      c,
      z.object({
        rows: z
          .array(z.record(z.string(), z.any()))
          .min(1, 'There are no products in that file.')
          .max(500, 'Upload up to 500 products at a time.'),
      }),
    );
    const errors: { row: number; message: string }[] = [],
      good: z.output<typeof product>[] = [];
    b.rows.forEach((x, i) => {
      const p = product.safeParse(x);
      if (p.success) good.push(p.data);
      else
        errors.push({
          row: i + 2,
          message: p.error.issues.map((q) => `${q.path.join('.')}: ${q.message}`).join(' '),
        });
    });
    if (errors.length)
      return c.json(
        {
          error: {
            code: 'rows',
            message: `${errors.length} ${errors.length === 1 ? 'row needs' : 'rows need'} fixing. Nothing was saved.`,
            rows: errors.slice(0, 20),
          },
        },
        422,
      );
    let added = 0,
      updated = 0;
    const rt = mine(c).id;
    e.db.tx(() => {
      for (const p of good) {
        const x = e.db.get(
          'SELECT id,name,image,description FROM products WHERE retailer_id=? AND lower(name)=lower(?)',
          rt,
          p.name,
        );
        if (x) {
          relabel(x.id, x, x.name, p.image || x.image);
          e.db.run(
            'UPDATE products SET description=?,category=?,price=?,stock=?,image=?,updated_at=? WHERE id=?',
            p.description,
            p.category,
            p.price,
            p.stock,
            p.image || x.image,
            iso(e),
            x.id,
          );
          retryHeld(e, 'product_id', x.id);
          updated++;
        } else {
          insert(rt, p);
          added++;
        }
      }
    });
    return c.json({ added, updated });
  });
  r.get('/orders', (c) =>
    c.json(
      e.db
        .all(
          `SELECT o.id,o.number,o.status,o.qty,o.total,o.note,o.commission_bps bps,o.created_at,o.updated_at,i.name item,i.image,g.occasion,g.event_date eventDate,g.delivery_name dName,g.delivery_phone dPhone,g.delivery_area dArea,g.delivery_notes dNotes
     FROM orders o JOIN registry_items i ON i.id=o.item_id JOIN registries g ON g.id=o.registry_id WHERE o.retailer_id=? AND o.status IN ${VISIBLE} AND EXISTS (SELECT 1 FROM order_events v WHERE v.order_id=o.id AND v.status='awaiting_retailer') ORDER BY o.updated_at DESC`,
          mine(c).id,
        )
        // An address is only shared while the shop needs it to deliver.
        .map((o) =>
          ['awaiting_retailer', 'placed', 'dispatched'].includes(o.status)
            ? o
            : { ...o, dName: '', dPhone: '', dArea: '', dNotes: '' },
        ),
    ),
  );
  r.post('/orders/:id/:action', async (c) => {
    const a = z.enum(['accept', 'decline', 'dispatch', 'deliver']).safeParse(c.req.param('action'));
    if (!a.success) throw notFound('That action');
    const b = await body(c, z.object({ note: text(200).default('') })),
      s = mine(c);
    if (a.data === 'decline' && !b.note)
      throw conflict('Tell us why, so we can explain it to the people who paid.');
    fulfil(e, s.id, c.req.param('id'), a.data, b.note, `shop:${s.name}`);
    return c.json({ ok: true });
  });
  r.get('/sales', (c) => {
    const id = mine(c).id;
    return c.json({
      weeks: weeks(id),
      owed: balance(e, `retailer:${id}`),
      ready: payable(e, id).amount,
      rates: CATEGORIES.map((k) => ({ category: k.label, bps: rateFor(e, id, k.id) })),
      records: e.db.all(
        'SELECT o.number,i.name item,cr.base,cr.rate_bps bps,cr.amount commission,cr.created_at at,p.reference payout FROM commission_records cr JOIN orders o ON o.id=cr.order_id JOIN registry_items i ON i.id=o.item_id LEFT JOIN payouts p ON p.id=cr.payout_id WHERE cr.retailer_id=? ORDER BY cr.created_at DESC',
        id,
      ),
      payouts: e.db.all(
        'SELECT amount,reference,created_at at FROM payouts WHERE retailer_id=? ORDER BY created_at DESC',
        id,
      ),
    });
  });
  r.post('/uploads', async (c) => {
    const b = await body(c, z.object({ image: z.string().max(3_600_000) }));
    return c.json({ url: await saveUpload(e, b.image) }, 201);
  });
  return r;
}
