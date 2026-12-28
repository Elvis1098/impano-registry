import { Check, Plus, Search, SlidersHorizontal } from 'lucide-react';
import { type FormEvent, type ReactNode, useDeferredValue, useState } from 'react';
import { Link } from 'react-router';
import { CATEGORIES, rwf } from '../../shared/domain';
import { useLoad } from '../lib/api';
import { Button, Empty, Failed, Input, Pic, Select, Skeleton } from './index';
export interface Product {
  id: string;
  name: string;
  description: string;
  category: string;
  price: number;
  stock: number;
  image: string;
  seller: string;
  location: string;
  deliveryNote: string;
  wanted: number;
}
const EARLY = 8;
/** Shared by the public shop window and every "add gifts" screen. */
export function Catalogue({
  picked,
  onPick,
  onOpen,
  first,
  onGoal,
  own,
}: {
  /** Adding something that isn't in our shops. Shown after the first few, where someone who can't find it will be looking. */ own?: ReactNode;
  picked?: Set<string>;
  onPick?: (p: Product) => void;
  onOpen?: (p: Product) => void;
  first?: string;
  onGoal?: () => void;
}) {
  const [q, setQ] = useState(''),
    [cat, setCat] = useState(first ?? ''),
    [max, setMax] = useState(''),
    [sort, setSort] = useState(''),
    [narrow, setNarrow] = useState(false);
  const dq = useDeferredValue(q),
    l = useLoad<Product[]>(`/products?${new URLSearchParams({ q: dq, category: cat, max, sort })}`),
    list = l.data ?? l.last,
    card = (p: Product) => (
      <ProductCard key={p.id} p={p} on={picked?.has(p.id)} onPick={onPick} onOpen={onOpen} />
    );
  return (
    <div className="stack picker">
      <div className="row">
        <label className="search" style={{ flex: '1 1 170px', position: 'relative' }}>
          <span className="vh">Search gifts</span>
          <Search size={19} style={{ position: 'absolute', left: 15, top: 16 }} aria-hidden />
          <Input
            type="search"
            placeholder="Search gifts or shops"
            value={q}
            style={{ paddingLeft: 44 }}
            onChange={(e) => setQ(e.target.value)}
          />
        </label>
        <Button kind="secondary" aria-expanded={narrow} onClick={() => setNarrow(!narrow)}>
          <SlidersHorizontal size={18} />
          Filter{max || sort ? ' (on)' : ''}
        </Button>
      </div>
      {narrow && (
        <div className="row">
          <label style={{ flex: '1 1 150px', maxWidth: 210 }}>
            <span className="vh">Price</span>
            <Select value={max} onChange={(e) => setMax(e.target.value)}>
              <option value="">Any price</option>
              {[50000, 100000, 250000, 500000].map((n) => (
                <option key={n} value={n}>
                  Up to {rwf(n)}
                </option>
              ))}
            </Select>
          </label>
          <label style={{ flex: '1 1 150px', maxWidth: 210 }}>
            <span className="vh">Sort</span>
            <Select value={sort} onChange={(e) => setSort(e.target.value)}>
              <option value="">Most requested</option>
              <option value="low">Price: low to high</option>
              <option value="high">Price: high to low</option>
              <option value="new">Newest</option>
            </Select>
          </label>
        </div>
      )}
      <div className="chips" role="group" aria-label="Category">
        {[{ id: '', label: 'Everything' }, ...CATEGORIES].map((c) => (
          <button key={c.id} type="button" aria-pressed={cat === c.id} onClick={() => setCat(c.id)}>
            {c.label}
          </button>
        ))}
      </div>
      {l.error ? (
        <Failed error={l.error} retry={l.reload} />
      ) : !list ? (
        <Skeleton />
      ) : !list.length ? (
        <Empty
          title="No gifts match"
          action={
            <Button
              kind="secondary"
              onClick={() => {
                setQ('');
                setCat('');
                setMax('');
              }}
            >
              Clear filters
            </Button>
          }
        >
          Try a different word or a higher price.
          {onPick && ' If we don’t have it, add it yourself, with a photo.'}
        </Empty>
      ) : (
        <div className="grid is-4" style={{ opacity: l.loading ? 0.6 : 1, marginTop: 14 }}>
          {(own ? list.slice(0, EARLY) : list).map(card)}
        </div>
      )}
      {own}
      {own && !!list && list.length > EARLY && (
        <div className="grid is-4" style={{ opacity: l.loading ? 0.6 : 1, marginTop: 14 }}>
          {list.slice(EARLY).map(card)}
        </div>
      )}
      {onGoal ? (
        <p className="goal-hint">
          Is it something a shop can’t deliver, like a trip or school fees?{' '}
          <button type="button" className="link" onClick={onGoal}>
            Add it as a goal
          </button>
        </p>
      ) : (
        !onPick && (
          <p className="goal-hint">
            Hoping for something a shop can’t deliver, like a trip or school fees?{' '}
            <Link className="link" to="/create?for=milestone">
              Start with a goal
            </Link>
          </p>
        )
      )}
    </div>
  );
}
export function ProductCard({
  p,
  on,
  onPick,
  onOpen,
}: {
  p: Product;
  on?: boolean;
  onPick?: (p: Product) => void;
  onOpen?: (p: Product) => void;
}) {
  return (
    <article className="prod">
      <div className="shot">
        <Pic src={p.image} />
        {onOpen && (
          <button
            type="button"
            className="cover"
            aria-label={`Details of ${p.name}`}
            onClick={() => onOpen(p)}
          />
        )}
        {onPick && (
          <button
            type="button"
            className={`add ${on ? 'is-on' : ''}`}
            aria-pressed={!!on}
            aria-label={on ? `Remove ${p.name}` : `Add ${p.name}`}
            onClick={() => onPick(p)}
          >
            {on ? <Check size={21} /> : <Plus size={22} />}
          </button>
        )}
      </div>
      <div>
        <h3>{onPick ? p.name : <Link to={`/gifts/${p.id}`}>{p.name}</Link>}</h3>
        <p className="price">{rwf(p.price)}</p>
        <p className="muted">{p.stock ? p.seller : 'Out of stock'}</p>
      </div>
    </article>
  );
}
export function FindForm({ initial = '', onSearch }: { initial?: string; onSearch: (q: string) => void }) {
  const [q, set] = useState(initial);
  const go = (e: FormEvent) => {
    e.preventDefault();
    onSearch(q.trim());
  };
  return (
    <form onSubmit={go} role="search">
      <label htmlFor="find">Looking for someone’s registry?</label>
      <Input
        id="find"
        type="search"
        placeholder="Their name, or paste a link"
        value={q}
        onChange={(e) => set(e.target.value)}
      />
      <Button type="submit" kind="secondary">
        Find it
      </Button>
    </form>
  );
}
/** A pasted link goes straight to the registry; anything else is a search. */
export function findTarget(q: string) {
  const m = /(?:\/r\/|#r-)([\w-]+)/.exec(q);
  return m ? `/r/${m[1]}` : `/find?q=${encodeURIComponent(q)}`;
}
