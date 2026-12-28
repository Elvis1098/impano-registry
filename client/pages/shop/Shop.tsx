import { Box, Home, Receipt, Store, Upload } from 'lucide-react';
import { type FormEvent, useMemo, useState } from 'react';
import { Link, useOutletContext, useSearchParams } from 'react-router';
import { Outlet } from 'react-router';
import { CATEGORIES, categoryLabel, num, occasion, pct, rwf } from '../../../shared/domain';
import { type ApiError, api, useAction, useLoad } from '../../lib/api';
import { plural, shortDate } from '../../lib/format';
import { Export } from '../../ui/Export';
import { Bars, type Col, Console, Table, parseCsv } from '../../ui/console';
import {
  Button,
  Confirm,
  Failed,
  Field,
  FormError,
  Input,
  Money,
  More,
  Note,
  PhotoInput,
  Pic,
  Raised,
  Select,
  Sheet,
  Skeleton,
  Status,
  Stepper,
  Tabs,
  Textarea,
  Toggle,
  btn,
  useToast,
} from '../../ui/index';
interface Overview {
  shop: {
    id: string;
    name: string;
    tagline: string;
    location: string;
    phone: string | null;
    email: string | null;
    deliveryNote: string;
    status: string;
  };
  toConfirm: number;
  toSend: number;
  onWay: number;
  monthSales: number;
  owed: number;
  ready: number;
  lowStock: { id: string; name: string; stock: number }[];
  wanted: { id: string; name: string; image: string; stock: number; n: number; value: number }[];
  funding: { n: number; value: number; raised: number };
  weeks: { to: string; sales: number }[];
}
type Ctx = { o: Overview; reload: () => Promise<void> };
const useShop = () => useOutletContext<Ctx>();
export function ShopLayout() {
  const l = useLoad<Overview>('/retailer'),
    o = l.data;
  return (
    <Console
      items={[
        { to: '/retailer', label: 'Today', icon: <Home size={19} /> },
        { to: '/retailer/orders', label: 'Orders', icon: <Box size={19} />, count: o?.toConfirm },
        { to: '/retailer/products', label: 'Products', icon: <Store size={19} /> },
        { to: '/retailer/sales', label: 'Sales', icon: <Receipt size={19} /> },
      ]}
    >
      {l.error ? (
        <Failed error={l.error} retry={l.reload} />
      ) : !o ? (
        <Skeleton n={4} kind="row" />
      ) : (
        <>
          {o.shop.status !== 'active' && (
            <div style={{ marginBottom: 24 }}>
              <Note
                tone="warn"
                title={
                  o.shop.status === 'pending' ? 'We’re reviewing your application' : 'Your shop is paused'
                }
              >
                {o.shop.status === 'pending'
                  ? 'You can add products now. Customers will see them once you’re approved.'
                  : 'Customers can’t see your products. Contact our team.'}
              </Note>
            </div>
          )}
          <Outlet context={{ o, reload: l.reload } satisfies Ctx} />
        </>
      )}
    </Console>
  );
}
interface Order {
  id: string;
  number: string;
  status: string;
  qty: number;
  total: number;
  note: string;
  bps: number;
  created_at: string;
  updated_at: string;
  item: string;
  image: string;
  occasion: string;
  eventDate: string | null;
  dName: string;
  dPhone: string;
  dArea: string;
  dNotes: string;
}
function Job({ x, reload }: { x: Order; reload: () => Promise<unknown> }) {
  const a = useAction(),
    say = useToast(),
    [ask, setAsk] = useState<'decline' | 'dispatch' | null>(null),
    [note, setNote] = useState('');
  const act = (what: string, msg: string) =>
    a.run(async () => {
      await api(`/retailer/orders/${x.id}/${what}`, { note });
      setAsk(null);
      setNote('');
      say(msg);
      await reload();
    });
  return (
    <article className="job">
      <Pic src={x.image} />
      <div>
        <h3>
          {x.qty > 1 && `${x.qty} × `}
          {x.item}
        </h3>
        <p className="muted small">
          {x.number}, {rwf(x.total)}, for a {occasion(x.occasion).label.toLowerCase()}
          {x.eventDate && ` on ${shortDate(x.eventDate)}`}
        </p>
        {x.dPhone ? (
          <p className="addr">
            {x.dName}, {x.dArea}. <a href={`tel:${x.dPhone}`}>{x.dPhone}</a>
            {x.dNotes && `. ${x.dNotes}`}
          </p>
        ) : (
          <p className="addr">
            <Status s={x.status} /> {x.note && <span className="muted small">{x.note}</span>}
          </p>
        )}
        {!ask && <FormError error={a.error} />}
      </div>
      <div className="side">
        {x.status === 'awaiting_retailer' && (
          <>
            <Button
              className="btn-s"
              kind="leaf"
              busy={a.busy}
              onClick={() => act('accept', 'Order confirmed')}
            >
              We have it
            </Button>
            <Button className="btn-s" kind="secondary" disabled={a.busy} onClick={() => setAsk('decline')}>
              Can’t supply
            </Button>
          </>
        )}
        {x.status === 'placed' && (
          <Button className="btn-s" onClick={() => setAsk('dispatch')}>
            Mark as sent
          </Button>
        )}
        {x.status === 'dispatched' && (
          <Button
            className="btn-s"
            kind="leaf"
            busy={a.busy}
            onClick={() => act('deliver', 'Marked as delivered')}
          >
            Mark as delivered
          </Button>
        )}
      </div>
      {ask === 'decline' && (
        <Confirm
          title="Can’t supply this order?"
          danger
          yes="Decline order"
          busy={a.busy}
          error={a.error}
          onClose={() => {
            setAsk(null);
            a.clear();
          }}
          onYes={() => void act('decline', 'Order declined')}
        >
          <p>Everyone who paid will be refunded, and the gift opens up again. This can’t be undone.</p>
          <Field label="Reason" hint="The guests will see this.">
            <Input
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Out of stock until next month"
            />
          </Field>
        </Confirm>
      )}
      {ask === 'dispatch' && (
        <Sheet
          title="Send this order"
          onClose={() => setAsk(null)}
          foot={
            <Button busy={a.busy} onClick={() => act('dispatch', 'Marked as sent')}>
              Mark as sent
            </Button>
          }
        >
          <div className="stack">
            <Field
              label="Delivery note"
              optional
              hint="A driver’s name and number, or a tracking code. The customer sees it."
            >
              <Input value={note} maxLength={200} onChange={(e) => setNote(e.target.value)} />
            </Field>
            <FormError error={a.error} />
          </div>
        </Sheet>
      )}
    </article>
  );
}
export function ShopToday() {
  const { o, reload } = useShop(),
    l = useLoad<Order[]>('/retailer/orders'),
    todo = (l.data ?? [])
      .filter((x) => ['awaiting_retailer', 'placed'].includes(x.status))
      .sort((a, b) => a.status.localeCompare(b.status)),
    both = () => Promise.all([l.reload(), reload()]);
  return (
    <div className="stack-l">
      <div>
        <h1>{o.shop.name}</h1>
        <p className="muted" style={{ marginTop: 6 }}>
          {o.toConfirm
            ? `${plural(o.toConfirm, 'order needs', 'orders need')} an answer from you.`
            : 'You’re up to date.'}
        </p>
      </div>
      <nav className="board" aria-label="Orders by stage">
        <Link to="/retailer/orders" className={o.toConfirm ? 'is-hot' : ''}>
          <b>{o.toConfirm}</b>
          <span>to confirm</span>
        </Link>
        <Link to="/retailer/orders?s=placed">
          <b>{o.toSend}</b>
          <span>to send</span>
        </Link>
        <Link to="/retailer/orders?s=dispatched">
          <b>{o.onWay}</b>
          <span>on the way</span>
        </Link>
      </nav>
      <div className="duo">
        <section className="sec">
          <header>
            <h2>Do next</h2>
          </header>
          {!l.data ? (
            <Skeleton n={2} kind="row" />
          ) : todo.length ? (
            <div className="queue">
              {todo.slice(0, 5).map((x) => (
                <Job key={x.id} x={x} reload={both} />
              ))}
            </div>
          ) : (
            <Note tone="good">Nothing to confirm or send right now.</Note>
          )}
        </section>
        <div className="stack-l">
          <section className="sec">
            <header>
              <h2>Your money</h2>
              <More to="/retailer/sales">Sales</More>
            </header>
            <dl className="ledger">
              <div>
                <dt>Delivered this month</dt>
                <dd>{rwf(o.monthSales)}</dd>
              </div>
              <div>
                <dt>Owed to you, after commission</dt>
                <dd>{rwf(o.owed)}</dd>
              </div>
            </dl>
          </section>
          {o.funding.n > 0 && (
            <section className="sec">
              <header>
                <h2>Being saved for</h2>
              </header>
              <p style={{ marginBottom: 12 }}>
                {plural(o.funding.n, 'shared gift')} from your shop, not yet fully funded.
              </p>
              <Raised raised={o.funding.raised} total={o.funding.value} />
            </section>
          )}
          <section className="sec">
            <header>
              <h2>On registries, not bought yet</h2>
            </header>
            {o.wanted.length ? (
              o.wanted.map((w) => (
                <div
                  className="cell"
                  key={w.id}
                  style={{ padding: '9px 0', borderBottom: '1px solid var(--line)' }}
                >
                  <div style={{ width: 44, height: 44, borderRadius: 4, overflow: 'hidden', flex: 'none' }}>
                    <Pic src={w.image} />
                  </div>
                  <div style={{ flex: 1 }}>
                    {w.name}
                    <small className="muted" style={{ display: 'block' }}>
                      {w.stock} in stock
                    </small>
                  </div>
                  <strong>{plural(w.n, 'list')}</strong>
                </div>
              ))
            ) : (
              <p className="muted">Nothing at the moment.</p>
            )}
          </section>
          {!!o.lowStock.length && (
            <section className="sec">
              <header>
                <h2>Running low</h2>
                <More to="/retailer/products">Update stock</More>
              </header>
              <dl className="ledger">
                {o.lowStock.map((p) => (
                  <div key={p.id}>
                    <dt>{p.name}</dt>
                    <dd>{p.stock ? `${p.stock} left` : 'None'}</dd>
                  </div>
                ))}
              </dl>
            </section>
          )}
        </div>
      </div>
    </div>
  );
}
const STAGES = [
  { id: 'awaiting_retailer', label: 'To confirm' },
  { id: 'placed', label: 'To send' },
  { id: 'dispatched', label: 'On the way' },
  { id: 'delivered', label: 'Delivered' },
  { id: 'cancelled', label: 'Cancelled' },
];
export function ShopOrders() {
  const { reload } = useShop(),
    [sp, set] = useSearchParams(),
    s = sp.get('s') ?? 'awaiting_retailer',
    l = useLoad<Order[]>('/retailer/orders'),
    inS = (id: string) =>
      (l.data ?? []).filter((x) => x.status === id || (id === 'cancelled' && x.status === 'refunded'));
  return (
    <>
      <h1 style={{ marginBottom: 18 }}>Orders</h1>
      <Tabs
        label="Order stage"
        value={s}
        onValue={(v) => set({ s: v }, { replace: true })}
        tabs={STAGES.map((x) => ({
          ...x,
          count: ['delivered', 'cancelled'].includes(x.id) ? 0 : inS(x.id).length,
        }))}
      />
      <div className="queue" style={{ marginTop: 20 }}>
        {l.error ? (
          <Failed error={l.error} retry={l.reload} />
        ) : !l.data ? (
          <Skeleton n={3} kind="row" />
        ) : inS(s).length ? (
          inS(s).map((x) => <Job key={x.id} x={x} reload={() => Promise.all([l.reload(), reload()])} />)
        ) : (
          <Note>No orders at this stage.</Note>
        )}
      </div>
    </>
  );
}
interface Prod {
  id: string;
  name: string;
  description: string;
  category: string;
  price: number;
  stock: number;
  image: string;
  status: 'active' | 'hidden';
  wanted: number;
}
export function ShopProducts() {
  const l = useLoad<Prod[]>('/retailer/products'),
    { reload } = useShop(),
    [q, setQ] = useState(''),
    [edit, setEdit] = useState<Partial<Prod> | null>(null),
    [imp, setImp] = useState(false),
    list = (l.data ?? []).filter((p) => p.name.toLowerCase().includes(q.toLowerCase())),
    again = async () => {
      await Promise.all([l.reload(), reload()]);
    };
  const cols: Col<Prod>[] = [
    {
      h: 'Product',
      lead: true,
      csv: (p) => p.name,
      v: (p) => (
        <div className="cell">
          <div style={{ width: 44, flex: 'none' }}>
            <Pic src={p.image} />
          </div>
          <div>
            {p.name}
            <small>{categoryLabel(p.category)}</small>
          </div>
        </div>
      ),
    },
    { h: 'Price', r: true, csv: (p) => p.price, v: (p) => rwf(p.price) },
    { h: 'Stock', r: true, csv: (p) => p.stock, v: (p) => <Stock p={p} reload={again} /> },
    { h: 'On registries', r: true, csv: (p) => p.wanted, v: (p) => p.wanted },
    {
      h: 'Status',
      csv: (p) => p.status,
      v: (p) => <Status s={p.status}>{p.status === 'active' ? 'On sale' : 'Hidden'}</Status>,
    },
    {
      h: '',
      act: true,
      r: true,
      v: (p) => (
        <Button kind="secondary" className="btn-s" onClick={() => setEdit(p)}>
          Edit
        </Button>
      ),
    },
  ];
  return (
    <>
      <div className="row between">
        <h1>Products</h1>
        <div className="row">
          <Button kind="secondary" onClick={() => setImp(true)}>
            <Upload size={18} />
            Upload a list
          </Button>
          <Button onClick={() => setEdit({ category: 'appliances', status: 'active' })}>Add a product</Button>
        </div>
      </div>
      <div className="bar-tools">
        <Input
          className="search"
          type="search"
          aria-label="Search products"
          placeholder="Search your products"
          value={q}
          onChange={(e) => setQ(e.target.value)}
        />
        <Export cols={cols} rows={list} name="products" />
      </div>
      {l.error ? (
        <Failed error={l.error} retry={l.reload} />
      ) : !l.data ? (
        <Skeleton n={5} kind="row" />
      ) : (
        <Table
          cols={cols}
          rows={list}
          empty={q ? `Nothing matches “${q}”.` : 'No products yet. Add one, or upload a list.'}
        />
      )}
      {edit && <ProductForm p={edit} onClose={() => setEdit(null)} onDone={again} />}
      {imp && <Import onClose={() => setImp(false)} onDone={again} />}
    </>
  );
}
function Stock({ p, reload }: { p: Prod; reload: () => Promise<void> }) {
  const [n, set] = useState(p.stock),
    a = useAction(),
    say = useToast();
  return (
    <span className="row" style={{ justifyContent: 'flex-end', gap: 8, flexWrap: 'nowrap' }}>
      {n !== p.stock && (
        <Button
          className="btn-s"
          busy={a.busy}
          onClick={() =>
            a.run(async () => {
              await api(`/retailer/products/${p.id}/stock`, { stock: n }, 'PATCH');
              await reload();
              say('Stock updated');
            })
          }
        >
          Save
        </Button>
      )}
      <Stepper value={n} onValue={set} min={0} max={9999} label={`Stock of ${p.name}`} />
    </span>
  );
}
function ProductForm({
  p,
  onClose,
  onDone,
}: {
  p: Partial<Prod>;
  onClose: () => void;
  onDone: () => Promise<void>;
}) {
  const [f, set] = useState({
      name: p.name ?? '',
      description: p.description ?? '',
      category: p.category ?? 'appliances',
      price: p.price ?? (null as number | null),
      stock: String(p.stock ?? ''),
      image: p.image ?? '',
      status: p.status ?? 'active',
    }),
    a = useAction(),
    say = useToast();
  const save = () =>
    a.run(async () => {
      await api(
        `/retailer/products${p.id ? `/${p.id}` : ''}`,
        { ...f, stock: f.stock === '' ? null : Number(f.stock), stockWas: p.id ? p.stock : undefined },
        p.id ? 'PUT' : 'POST',
      );
      await onDone();
      say(p.id ? 'Product saved' : 'Product added');
      onClose();
    });
  return (
    <Sheet
      title={p.id ? 'Edit product' : 'Add a product'}
      onClose={onClose}
      foot={
        <Button busy={a.busy} onClick={save}>
          {p.id ? 'Save product' : 'Add product'}
        </Button>
      }
    >
      <div className="stack">
        <PhotoInput endpoint="/retailer/uploads" value={f.image} onValue={(image) => set({ ...f, image })} />
        <Field label="Name" error={a.field('name')}>
          <Input value={f.name} maxLength={120} onChange={(e) => set({ ...f, name: e.target.value })} />
        </Field>
        <div className="two">
          <Field label="Price" error={a.field('price')}>
            <Money value={f.price} onValue={(price) => set({ ...f, price })} />
          </Field>
          <Field label="In stock" error={a.field('stock')}>
            <Input
              inputMode="numeric"
              value={f.stock}
              onChange={(e) => set({ ...f, stock: e.target.value.replace(/\D/g, '').slice(0, 6) })}
            />
          </Field>
        </div>
        <Field label="Category" error={a.field('category')}>
          <Select value={f.category} onChange={(e) => set({ ...f, category: e.target.value })}>
            {CATEGORIES.map((c) => (
              <option key={c.id} value={c.id}>
                {c.label}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Description" optional error={a.field('description')}>
          <Textarea
            rows={4}
            value={f.description}
            maxLength={1000}
            onChange={(e) => set({ ...f, description: e.target.value })}
          />
        </Field>
        <Toggle
          checked={f.status === 'active'}
          onChange={(v) => set({ ...f, status: v ? 'active' : 'hidden' })}
          label="On sale"
          hint="Hidden products stay in your list but can’t be added or bought."
        />
        {p.id && <p className="muted small">A new price applies to gifts nobody has paid towards yet.</p>}
        {a.error && !Object.keys(a.error.fields).length && <FormError error={a.error} />}
      </div>
    </Sheet>
  );
}
const SAMPLE =
  'name,category,price,stock,description\nEnamel stock pot 8 L,kitchen,48000,12,Holds enough for ten\nCotton table runner,living,16000,30,';
function Import({ onClose, onDone }: { onClose: () => void; onDone: () => Promise<void> }) {
  const [t, setT] = useState(''),
    a = useAction(),
    say = useToast();
  const rows = useMemo(() => {
    const [h, ...b] = parseCsv(t);
    if (!h) return [];
    const k = h.map((x) => x.toLowerCase());
    return b.map((r) => {
      const o: Record<string, unknown> = {};
      k.forEach((c, i) => {
        const v = r[i] ?? '';
        if (c === 'price' || c === 'stock')
          o[c] = /^[\d\s,.]+$/.test(v) ? Number(v.replace(/[\s,.]/g, '')) : NaN;
        else if (c === 'category')
          o[c] =
            CATEGORIES.find((x) => x.id === v.toLowerCase() || x.label.toLowerCase() === v.toLowerCase())
              ?.id ?? v;
        else if (['name', 'description', 'image'].includes(c)) o[c] = v;
      });
      return o;
    });
  }, [t]);
  const go = () =>
      a.run(async () => {
        const r = await api<{ added: number; updated: number }>('/retailer/products/import', { rows });
        await onDone();
        say(`${r.added} added, ${r.updated} updated`);
        onClose();
      }),
    e = a.error as ApiError | null;
  return (
    <Sheet
      wide
      title="Upload a product list"
      onClose={onClose}
      foot={
        <Button busy={a.busy} disabled={!rows.length} onClick={go}>
          {rows.length ? `Upload ${plural(rows.length, 'product')}` : 'Upload'}
        </Button>
      }
    >
      <div className="stack">
        <p>
          In your spreadsheet, choose “Save as CSV”, then open the file here or paste the rows. The first row
          must name the columns: name, category, price, stock, description. A product with the same name is
          updated.
        </p>
        <p className="muted small">Categories: {CATEGORIES.map((c) => c.label).join(', ')}.</p>
        <div className="row">
          <label className={btn('secondary')}>
            <Upload size={18} />
            Open a CSV file
            <input
              type="file"
              accept=".csv,text/csv"
              hidden
              onChange={async (x) => {
                const f = x.target.files?.[0];
                if (f) setT((await f.text()).replace(/^\ufeff/, ''));
                x.target.value = '';
              }}
            />
          </label>
          <button className="link" onClick={() => setT(SAMPLE)}>
            Use an example
          </button>
        </div>
        <Field label="Product rows">
          <Textarea
            rows={7}
            value={t}
            onChange={(x) => setT(x.target.value)}
            style={{ fontFamily: 'ui-monospace, monospace', fontSize: 14.5 }}
          />
        </Field>
        <FormError error={e} />
        {e?.rows && (
          <ul className="ticks small">
            {e.rows.map((r) => (
              <li key={r.row}>
                <strong>Row {r.row}</strong>
                {r.message}
              </li>
            ))}
          </ul>
        )}
      </div>
    </Sheet>
  );
}
interface Sale {
  number: string;
  item: string;
  base: number;
  bps: number;
  commission: number;
  at: string;
  payout: string | null;
}
export function ShopSales() {
  const l = useLoad<{
      weeks: { to: string; sales: number }[];
      owed: number;
      ready: number;
      records: Sale[];
      rates: { category: string; bps: number }[];
    }>('/retailer/sales'),
    { o, reload } = useShop(),
    d = l.data,
    a = useAction(),
    say = useToast(),
    [f, set] = useState({
      tagline: o.shop.tagline,
      location: o.shop.location,
      phone: o.shop.phone ?? '',
      deliveryNote: o.shop.deliveryNote,
    });
  if (l.error) return <Failed error={l.error} retry={l.reload} />;
  if (!d) return <Skeleton n={4} kind="row" />;
  const cols: Col<Sale>[] = [
      {
        h: 'Gift',
        lead: true,
        csv: (r) => r.item,
        v: (r) => (
          <>
            {r.item}
            <small>{r.number}</small>
          </>
        ),
      },
      { h: 'Order', v: () => null, csv: (r) => r.number },
      { h: 'Delivered', csv: (r) => r.at.slice(0, 10), v: (r) => shortDate(r.at) },
      { h: 'Sale', r: true, csv: (r) => r.base, v: (r) => rwf(r.base) },
      {
        h: 'Commission',
        r: true,
        csv: (r) => r.commission,
        v: (r) => (
          <>
            {rwf(r.commission)}
            <small>{pct(r.bps)}</small>
          </>
        ),
      },
      {
        h: 'You receive',
        r: true,
        csv: (r) => r.base - r.commission,
        v: (r) => <strong>{rwf(r.base - r.commission)}</strong>,
      },
      {
        h: 'Paid to you',
        csv: (r) => r.payout ?? '',
        v: (r) => (r.payout ? <Status s="succeeded">{r.payout}</Status> : <Status s="pending">Due</Status>),
      },
    ],
    shown = cols.filter((c) => c.h !== 'Order'),
    sold = d.records.reduce((s, r) => s + r.base, 0),
    rates = [...new Set(d.rates.map((r) => r.bps))];
  const save = (e: FormEvent) => {
    e.preventDefault();
    void a.run(async () => {
      await api('/retailer/shop', f, 'PATCH');
      await reload();
      say('Shop details saved');
    });
  };
  return (
    <div className="stack-l">
      <h1>Sales</h1>
      <dl className="kpis">
        <div>
          <dt>Delivered, all time</dt>
          <dd>
            {num(sold)}
            <small>RWF</small>
          </dd>
        </div>
        <div>
          <dt>Commission</dt>
          <dd>
            {num(d.records.reduce((s, r) => s + r.commission, 0))}
            <small>{rates.length === 1 ? `RWF at ${pct(rates[0]!)}` : 'RWF'}</small>
          </dd>
        </div>
        <div>
          <dt>Owed to you</dt>
          <dd>
            {num(d.owed)}
            <small>RWF</small>
          </dd>
        </div>
        <div>
          <dt>Ready to pay out</dt>
          <dd>
            {num(d.ready)}
            <small>{d.ready < d.owed ? 'some orders have an open problem' : 'RWF'}</small>
          </dd>
        </div>
      </dl>
      <section className="panel">
        <h2>Delivered sales by week</h2>
        <Bars
          title="Sales"
          fmt={rwf}
          data={d.weeks.map((w) => ({ label: shortDate(w.to), value: w.sales }))}
        />
      </section>
      <section className="sec">
        <header>
          <h2>Transactions</h2>
          <Export cols={cols} rows={d.records} name="sales" />
        </header>
        <Table
          cols={shown}
          rows={d.records as (Sale & { id?: string })[]}
          empty="Sales appear here once an order is delivered."
        />
      </section>
      <form className="sec stack" style={{ maxWidth: 640 }} onSubmit={save}>
        <h2>Shop details</h2>
        <div className="two">
          <Field label="What you sell" error={a.field('tagline')}>
            <Input value={f.tagline} onChange={(e) => set({ ...f, tagline: e.target.value })} />
          </Field>
          <Field label="Location" error={a.field('location')}>
            <Input value={f.location} onChange={(e) => set({ ...f, location: e.target.value })} />
          </Field>
          <Field label="Phone" error={a.field('phone')}>
            <Input value={f.phone} onChange={(e) => set({ ...f, phone: e.target.value })} />
          </Field>
          <Field label="Delivery promise" error={a.field('deliveryNote')}>
            <Input
              value={f.deliveryNote}
              onChange={(e) => set({ ...f, deliveryNote: e.target.value })}
              placeholder="Free delivery in Kigali"
            />
          </Field>
        </div>
        <p>
          <Button type="submit" busy={a.busy}>
            Save
          </Button>
        </p>
      </form>
    </div>
  );
}
