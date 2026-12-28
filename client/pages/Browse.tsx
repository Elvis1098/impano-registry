import { Truck } from 'lucide-react';
import { useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router';
import { categoryLabel, occasion, rwf } from '../../shared/domain';
import { api, useAction, useLoad } from '../lib/api';
import { fullDate } from '../lib/format';
import { useSession } from '../lib/session';
import { Catalogue, FindForm, type Product, findTarget } from '../ui/gifts';
import { Button, Empty, Failed, FormError, Pic, Sheet, Skeleton, btn, useToast } from '../ui/index';
import { addToDraft } from './draft';
export function Gifts() {
  return (
    <div className="wrap page">
      <div className="band-head" style={{ marginBottom: 28 }}>
        <h1>Browse gifts</h1>
        <p className="lead">From shops and makers in Rwanda, delivered to the person you’re celebrating.</p>
      </div>
      <Catalogue />
    </div>
  );
}
export function GiftPage() {
  const { id } = useParams(),
    l = useLoad<Product>(`/products/${id}`),
    { session } = useSession(),
    [pick, setPick] = useState(false),
    nav = useNavigate(),
    say = useToast(),
    mine = useLoad<any[]>(pick ? '/me/registries' : null),
    a = useAction(),
    p = l.data;
  if (l.error) return <Failed error={l.error} retry={l.reload} />;
  if (!p)
    return (
      <div className="wrap page">
        <Skeleton n={3} />
      </div>
    );
  const add = () => {
    if (session?.user?.role === 'customer') return setPick(true);
    addToDraft({
      source: 'partner',
      productId: p.id,
      name: p.name,
      image: p.image,
      price: p.price,
      seller: p.seller,
    });
    say('Added to your new registry');
    nav('/create');
  };
  return (
    <div className="wrap page">
      <div className="split" style={{ alignItems: 'start' }}>
        <div style={{ aspectRatio: 1, borderRadius: 6, overflow: 'hidden' }}>
          <Pic src={p.image} alt={p.name} eager />
        </div>
        <div className="stack" style={{ gap: 22 }}>
          <p className="muted">{categoryLabel(p.category)}</p>
          <h1 style={{ fontSize: 'clamp(32px,4vw,48px)' }}>{p.name}</h1>
          <p className="serif" style={{ fontSize: 29 }}>
            {rwf(p.price)}
          </p>
          <p className="lead" style={{ color: 'inherit' }}>
            {p.description}
          </p>
          <p className="row">
            <Truck size={20} />
            {p.deliveryNote || 'Delivered by the shop'}
          </p>
          <p className="muted">
            Sold by {p.seller}, {p.location}. {p.stock ? '' : 'Out of stock at the moment.'}
          </p>
          {(!session?.user || session.user.role === 'customer') && (
            <p>
              <Button onClick={add}>Add to a registry</Button>
            </p>
          )}
        </div>
      </div>
      {pick && (
        <Sheet title="Add to which registry?" onClose={() => setPick(false)}>
          <div className="stack">
            <FormError error={a.error} />
            {!mine.data ? (
              <Skeleton n={2} kind="row" />
            ) : (
              <div className="menu">
                {mine.data
                  .filter((r) => r.status === 'active')
                  .map((r) => (
                    <button
                      key={r.id}
                      disabled={a.busy}
                      onClick={() =>
                        a.run(async () => {
                          await api(`/me/registries/${r.id}/items`, { source: 'partner', productId: p.id });
                          setPick(false);
                          say(`Added to ${r.title}`);
                        })
                      }
                    >
                      {r.title}
                    </button>
                  ))}
                <Link
                  to="/create"
                  onClick={() =>
                    addToDraft({
                      source: 'partner',
                      productId: p.id,
                      name: p.name,
                      image: p.image,
                      price: p.price,
                      seller: p.seller,
                    })
                  }
                >
                  Start a new registry
                </Link>
              </div>
            )}
          </div>
        </Sheet>
      )}
    </div>
  );
}
export function Find() {
  const [s] = useSearchParams(),
    q = s.get('q') ?? '',
    nav = useNavigate(),
    l = useLoad<any[]>(`/registries/search?q=${encodeURIComponent(q)}`);
  return (
    <>
      <section className="find">
        <div className="wrap" style={{ paddingBlock: 'clamp(24px,4vw,50px)' }}>
          <h1 style={{ marginBottom: 10 }}>Find a registry</h1>
          <FindForm key={q} initial={q} onSearch={(v) => nav(findTarget(v), { replace: true })} />
        </div>
      </section>
      <div className="wrap page" style={{ paddingTop: 34 }}>
        {l.error ? (
          <Failed error={l.error} retry={l.reload} />
        ) : !l.data ? (
          <Skeleton n={3} />
        ) : !l.data.length ? (
          <Empty
            title={q ? `Nothing public for “${q}”` : 'No public registries yet'}
            action={
              <Link className={btn('secondary')} to="/create">
                Create a registry
              </Link>
            }
          >
            Many people share theirs by link only, so it won’t appear here. Ask them to send it to you on
            WhatsApp.
          </Empty>
        ) : (
          <>
            <p className="muted" style={{ marginBottom: 22 }}>
              {q ? `Public registries matching “${q}”` : 'Recent public registries'}
            </p>
            <div className="grid">
              {l.data.map((r) => (
                <Link key={r.slug} className="reg-card" to={`/r/${r.slug}`}>
                  <div className="shot">
                    <Pic src={r.cover} pos={r.coverPos} />
                  </div>
                  <div>
                    <h3>{r.title}</h3>
                    <p className="muted small">
                      {occasion(r.occasion).label}
                      {r.eventDate && `, ${fullDate(r.eventDate)}`}
                    </p>
                  </div>
                </Link>
              ))}
            </div>
          </>
        )}
      </div>
    </>
  );
}
