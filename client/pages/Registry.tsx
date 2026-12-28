import { ArrowDown, Check, ExternalLink, Gift, HandHeart, Lock, Maximize2, Store, Truck } from 'lucide-react';
import { type CSSProperties, type FormEvent, type ReactNode, useEffect, useMemo, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router';
import { MIN_CONTRIBUTION, ORDER_STATUS, type OrderStatus, occasion, rwf } from '../../shared/domain';
import { api, registryCode, useAction, useLoad } from '../lib/api';
import { countdown, fullDate, longDate, plural, quoted, stop } from '../lib/format';
import { type Promised, type Unfinished, cancelPayment, keepReservation, useGiven } from '../lib/given';
import { useSession } from '../lib/session';
import { giftUrl, registryUrl, whatsapp, withCode } from '../lib/share';
import { type Giveable, HowMuch, type Way, dueFor, startWay } from '../ui/amount';
import { type Goal, GoalCard } from '../ui/goals';
import { Avatar } from '../ui/photo';
import {
  Button,
  Choice,
  Empty,
  Failed,
  Field,
  FormError,
  Input,
  Note,
  Pic,
  Raised,
  ShareButtons,
  Sheet,
  Skeleton,
  Stepper,
  Textarea,
  Toggle,
  WhatsAppIcon,
  btn,
  useToast,
} from '../ui/index';
export interface GuestItem {
  id: string;
  name: string;
  image: string;
  imagePos: string;
  source: 'partner' | 'external' | 'custom';
  pot: { state: 'open' | 'reached' | 'ended' | 'closed' | 'used'; topped: number } | null;
  decideBy: string | null;
  seller: string;
  url: string | null;
  category: string | null;
  price: number;
  qty: number;
  total: number;
  priority: string;
  note: string;
  group: boolean;
  state: 'available' | 'funding' | 'reserved' | 'unavailable' | 'gifted' | 'claimed';
  share: number;
  given: number;
  raised: number;
  held: number;
  remaining: number;
  left: number;
  gifted: number;
  givers: number;
  orderStatus: string | null;
  deliveryNote: string;
  description: string;
}
export interface GuestRegistry {
  slug: string;
  id?: string;
  mine: boolean;
  occasion: string;
  title: string;
  hosts: string;
  story: string;
  eventDate: string | null;
  cover: string;
  coverPos: string;
  avatar: string;
  /** The name on the account behind this, if they agreed to show it. Nobody has checked it. */ organiser:
    string | null;
  /** Money for the hosts to place: the most the list can still use, and when unused money goes back. */ any: {
    most: number;
    by: string;
  } | null;
  status: string;
  shortfall: string;
  shortBy: string;
  privacy: string;
  items: GuestItem[];
  goals: Goal[];
  givers: number;
  wishes: { name: string | null; message: string; at: string }[];
}
const GROUND: Record<string, string> = {
  wedding: '#eadfd3',
  birthday: '#ecd3c8',
  baby: '#d8dccf',
  home: '#e0bfb0',
  graduation: '#e6dccb',
  anniversary: '#eadfd3',
  milestone: '#efdccb',
  festive: '#e0bfb0',
};
export const giveable = (i: GuestItem): Giveable => ({
  goal: i.source !== 'partner',
  parts: i.group,
  several: i.source === 'partner' && i.qty > 1,
  price: i.source === 'partner' ? i.price : i.total,
  left: i.left,
  given: i.raised + i.held,
  remaining: i.remaining,
  min: Math.min(MIN_CONTRIBUTION, i.remaining),
});
export const isDone = (i: GuestItem) => i.state === 'gifted' || i.state === 'claimed';
const shareText = (r: GuestRegistry) => `${r.title}: here’s the gift registry.`;

export function CodeGate({
  slug,
  message,
  onOpen,
  wrong,
}: {
  slug: string;
  message: string;
  onOpen: () => void;
  wrong: boolean;
}) {
  const [v, set] = useState('');
  return (
    <div className="wrap narrow page">
      <form
        className="stack"
        onSubmit={(e) => {
          e.preventDefault();
          registryCode.set(slug, v.trim().toUpperCase());
          onOpen();
        }}
      >
        <Lock size={34} />
        <h1 style={{ fontSize: 42 }}>This one’s private</h1>
        <p className="lead">
          {wrong
            ? 'Enter the code from the message you were sent.'
            : `${message} Enter the code they sent you.`}
        </p>
        <Field label="Access code" error={wrong ? message : undefined}>
          <Input
            value={v}
            onChange={(e) => set(e.target.value)}
            autoCapitalize="characters"
            autoComplete="off"
            required
            style={{ letterSpacing: '.12em', textTransform: 'uppercase' }}
          />
        </Field>
        <p>
          <Button type="submit">Open the registry</Button>
        </p>
      </form>
    </div>
  );
}
/** The top of a registry. Also shown while creating one, so what's previewed is what's published. */
export function Mast({
  r,
  children,
}: {
  r: {
    occasion: string;
    title: string;
    hosts: string;
    eventDate: string | null;
    story: string;
    cover: string;
    coverPos: string;
    avatar?: string;
    organiser?: string | null;
  };
  children?: ReactNode;
}) {
  const o = occasion(r.occasion),
    left = r.eventDate && countdown(r.eventDate),
    named = r.hosts && !r.title.toLowerCase().includes(r.hosts.toLowerCase());
  return (
    <header className="mast" style={{ '--mast': GROUND[r.occasion] ?? '#eadfd3' } as CSSProperties}>
      <div className="mast-in">
        <div className="mast-text">
          <p className="mast-who">
            <span>
              {o.id === 'other' ? 'Gift registry' : `${o.label} registry`}
              {named && (
                <>
                  {' '}
                  from <strong>{r.hosts}</strong>
                </>
              )}
            </span>
          </p>
          <h1>{r.title}</h1>
          {r.eventDate && (
            <p className="when">
              {longDate(r.eventDate)}
              {left && <span>, {left.toLowerCase()}</span>}
            </p>
          )}
          {r.story && <p className="prose">{r.story}</p>}
          {r.organiser && (
            <p className="mast-by">
              <Avatar photo={r.avatar ?? ''} name={r.organiser} size={40} />
              <span>
                Organised by <strong>{r.organiser}</strong>
              </span>
            </p>
          )}
          {children}
        </div>
        <div className={`cover ${r.cover.startsWith('/img/') ? '' : 'is-own'}`}>
          <Pic src={r.cover} pos={r.coverPos} eager />
        </div>
      </div>
    </header>
  );
}
/** Someone who gave here may have a question waiting, and might not have seen the message. */
function Waiting({
  slug,
  given: { all },
  onChange,
}: {
  slug: string;
  given: ReturnType<typeof useGiven>;
  onChange: () => void;
}) {
  const here = <T extends { slug: string }>(l?: T[]) => l?.filter((g) => g.slug === slug) ?? [],
    q = here(all?.gifts).find((g) => g.question),
    p = here(all?.pending)[0],
    c = here(all?.reserved).find((x) => x.status === 'reserved');
  if (!q && !p && !c) return null;
  return (
    <div className="wrap stack" style={{ paddingTop: 22 }}>
      {q && (
        <Note
          tone="warn"
          title={`${q.hosts} would like to ask you about your gift`}
          action={
            <Link className={btn('secondary', 'btn-s')} to={`/receipt/${q.token}`}>
              See the question
            </Link>
          }
        >
          Nothing changes unless you agree.
        </Note>
      )}
      {p && <Unpaid p={p} onChange={onChange} />}
      {c && (
        <Note
          title={`You said you’d get ${quoted(c.item)}`}
          action={
            <Link className={btn('secondary', 'btn-s')} to={`/reserved/${c.token}`}>
              Open it
            </Link>
          }
        >
          See where to buy it, or tell {c.hosts} it’s done.
        </Note>
      )}
    </div>
  );
}
/** A payment this person started and left. Their own hold is what makes the gift look taken, so they can finish it or let it go. */
export function Unpaid({ p, onChange }: { p: Unfinished; onChange: () => void }) {
  const a = useAction();
  return (
    <div className="stack-s">
      <Note tone="warn" title={`You haven’t finished paying for ${quoted(p.item)}`}>
        {rwf(p.amount)} is being held for you. Nothing has been charged.
      </Note>
      <div className="row">
        {p.resume && (
          <Link className={btn('primary', 'btn-s')} to={p.resume}>
            Continue to payment
          </Link>
        )}
        <Button
          kind="secondary"
          className="btn-s"
          busy={a.busy}
          onClick={() =>
            a.run(async () => {
              await cancelPayment(p.token);
              onChange();
            })
          }
        >
          Cancel, or start again
        </Button>
      </div>
      <FormError error={a.error} />
    </div>
  );
}
const goTo = (id: string) => {
  const el = document.getElementById(id);
  el?.scrollIntoView({
    behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth',
  });
  el?.focus({ preventScroll: true });
};
const canTake = (i: GuestItem) => i.state === 'available' || i.state === 'funding';
export default function RegistryPage() {
  const { slug = '', gift } = useParams(),
    { session } = useSession(),
    l = useLoad<GuestRegistry>(`/r/${slug}`),
    nav = useNavigate(),
    at = useLocation(),
    given = useGiven(!!session?.user),
    r = l.data;
  const [only, setOnly] = useState('all'),
    [allWishes, setAllWishes] = useState(false);
  useEffect(() => {
    if (!r || r.mine) return;
    const k = `seen:${slug}`;
    try {
      if (sessionStorage.getItem(k)) return;
      sessionStorage.setItem(k, '1');
    } catch {
      /* count it anyway */
    }
    void api(`/r/${slug}/seen`, {}).catch(() => {});
  }, [!!r, slug]);
  // Someone else may be giving at the same time, so refresh when the guest comes back to the tab.
  useEffect(() => {
    const f = () => {
      if (document.visibilityState === 'visible') void l.reload();
    };
    document.addEventListener('visibilitychange', f);
    return () => document.removeEventListener('visibilitychange', f);
  }, [l.reload]);
  useEffect(() => {
    if (r) document.title = `${r.title}: gift registry`;
  }, [r]);
  const items = r?.items ?? [],
    goals = r?.goals ?? [],
    done = items.filter(isDone),
    promised = done.filter((i) => i.state === 'claimed' && !i.gifted).length,
    left = items.filter((i) => !isDone(i)),
    started = left.filter((i) => i.state === 'funding');
  const filters = useMemo(
    () =>
      [
        { id: 'all', label: 'Everything', f: () => true },
        { id: 'small', label: 'Under 50,000 RWF', f: (i: GuestItem) => i.price > 0 && i.price < 50000 },
        { id: 'started', label: 'Already started', f: (i: GuestItem) => i.state === 'funding' },
        { id: 'most', label: 'Most wanted', f: (i: GuestItem) => i.priority === 'most' },
      ]
        .map((x) => ({ ...x, n: left.filter(x.f).length }))
        .filter((x) => x.id === 'all' || (x.n > 0 && x.n < left.length)),
    [items],
  );
  if (l.error?.code === 'code_required' || l.error?.code === 'wrong_code')
    return (
      <CodeGate
        slug={slug}
        message={l.error.message}
        wrong={l.error.code === 'wrong_code'}
        onOpen={() => void l.reload()}
      />
    );
  if (l.error) return <Failed error={l.error} retry={l.reload} />;
  if (!r)
    return (
      <div className="wrap page">
        <Skeleton />
      </div>
    );
  const active = r.status === 'active',
    open = gift ? items.find((i) => i.id === gift) : undefined,
    url = registryUrl(slug),
    shared = () => void api(`/r/${slug}/shared`, {}).catch(() => {});
  const all = only === 'all' || !filters.some((f) => f.id === only),
    shown = all ? left : left.filter(filters.find((f) => f.id === only)!.f);
  // One gift leads: the one friends are closest to finishing, since that's where a little more does the most.
  const near = (i: GuestItem) => i.raised / i.share,
    group = shown.filter((i) => i.group && canTake(i)),
    lead =
      all && left.length > 3
        ? (group.filter((i) => i.raised > 0).sort((a, b) => near(b) - near(a) || b.price - a.price)[0] ??
          group.find((i) => i.priority === 'most'))
        : undefined;
  // After it, what they want most, then from the smallest price up, so there's something for every pocket near the top.
  const rest = shown
    .filter((i) => i !== lead)
    .sort(
      (a, b) =>
        Number(canTake(b)) - Number(canTake(a)) ||
        Number(b.priority === 'most') - Number(a.priority === 'most') ||
        (a.price || 1e9) - (b.price || 1e9),
    );
  const headline = !items.length
    ? 'The list is still being made'
    : !left.length
      ? 'Every gift is taken care of'
      : done.length || started.length
        ? `${plural(left.length, 'gift')} still to give`
        : `${plural(items.length, 'gift')} to choose from`;
  const so = [
    done.length > promised && `${done.length - promised} already given`,
    promised && `${promised} reserved`,
    started.length && `${started.length} started`,
  ]
    .filter(Boolean)
    .join(', ');
  const anyCard = r.any && active && all && <AnyCard r={r} />;
  // On a milestone the goal is the point; at a wedding the gifts are.
  const goalsFirst = goals.length > 0 && (r.occasion === 'milestone' || items.length < goals.length + 2),
    one = goals.length === 1,
    giving = active && (left.some(canTake) || goals.some((g) => g.state === 'open'));
  const goalPart = goals.length > 0 && (
    <section
      id="goals"
      tabIndex={-1}
      className={`goals ${goalsFirst ? 'is-first' : ''}`}
      aria-labelledby="goals-h"
    >
      <div className="goals-head">
        <h2 id="goals-h">
          {one ? `One thing ${r.hosts} would love to do` : `What ${r.hosts} would love to do`}
        </h2>
        <p className="muted">Give any amount. It goes straight to whoever has to be paid.</p>
      </div>
      <div className={`goal-list ${one ? '' : 'is-many'}`}>
        {goals.map((g) => (
          <GoalCard key={g.id} g={g} slug={slug} wide={one} closed={!active} />
        ))}
      </div>
    </section>
  );
  const refresh = () => {
    void l.reload();
    void given.reload();
  };
  const wishes = allWishes ? r.wishes : r.wishes.slice(0, 6);
  return (
    <>
      {r.mine && (
        <div style={{ background: 'var(--ink)', color: '#fff' }}>
          <div className="wrap row between" style={{ paddingBlock: 9 }}>
            <span>This is what your guests see.</span>
            <span className="row" style={{ gap: 20 }}>
              <Link className="link" to={`/me/r/${r.id}?tab=settings`}>
                Change cover
              </Link>
              <Link className="link" to={`/me/r/${r.id}`}>
                Manage registry
              </Link>
            </span>
          </div>
        </div>
      )}
      <Mast r={r}>
        {giving && (
          <div className="mast-go">
            <Button onClick={() => goTo(goalsFirst ? 'goals' : 'gifts')}>
              {goalsFirst ? 'See how to help' : 'Choose a gift'}
              <ArrowDown size={18} />
            </Button>
            <a
              className={btn('secondary')}
              href={whatsapp(`${withCode(shareText(r), slug)}\n${url}`)}
              target="_blank"
              rel="noopener noreferrer"
              onClick={shared}
            >
              <WhatsAppIcon />
              Share
            </a>
          </div>
        )}
        {giving && (
          <p className="mast-how">
            Give a whole gift, or any part from {rwf(MIN_CONTRIBUTION)}. No account needed.{' '}
            <Link className="link" to="/help">
              How giving works
            </Link>
          </p>
        )}
      </Mast>
      <Waiting slug={slug} given={given} onChange={refresh} />
      <div className="wrap page">
        {!active && (
          <div style={{ marginBottom: 24 }}>
            <Note title="This registry is closed">
              {r.hosts} {r.hosts.includes('&') ? 'aren’t' : 'isn’t'} taking more gifts, but you can still see
              the list.
            </Note>
          </div>
        )}
        {goalsFirst && goalPart}
        {(items.length > 0 || !goals.length) && (
          <section id="gifts" tabIndex={-1} aria-labelledby="gifts-h">
            <div className="tally">
              <h2 id="gifts-h">{headline}</h2>
              {so && (
                <p className="muted">
                  {so[0]!.toUpperCase() + so.slice(1)}
                  {done.length > 0 && left.length > 0 && (
                    <>
                      .{' '}
                      <button type="button" className="link" onClick={() => goTo('given')}>
                        See them
                      </button>
                    </>
                  )}
                </p>
              )}
            </div>
            {left.length > 5 && filters.length > 1 && (
              <div className="chips" role="group" aria-label="Show">
                {filters.map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    aria-pressed={f.id === (all ? 'all' : only)}
                    onClick={() => setOnly(f.id)}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
            )}
            {!items.length ? (
              <Empty title="No gifts yet">Check back soon, or ask {r.hosts} what they’d like.</Empty>
            ) : !left.length ? (
              <p className="lead">Thank you to everyone who gave. {r.hosts} will see your messages.</p>
            ) : (
              <>
                {lead && <Lead i={lead} slug={slug} live={active} />}
                <ul className="cards">
                  {rest.slice(0, 4).map((i) => (
                    <Card key={i.id} i={i} slug={slug} live={active} />
                  ))}
                  {anyCard && <li className="any-slot">{anyCard}</li>}
                  {rest.slice(4).map((i) => (
                    <Card key={i.id} i={i} slug={slug} live={active} />
                  ))}
                </ul>
                {all && !goalsFirst && lead && goalPart}
              </>
            )}
          </section>
        )}
        {!goalsFirst && !(all && lead) && goalPart}
        {!!done.length && (
          <section id="given" tabIndex={-1} className="given" aria-labelledby="given-h">
            <h2 id="given-h">Already taken care of</h2>
            <p className="muted">Thank you to everyone who gave.</p>
            <ul>
              {done.map((i) => (
                <li key={i.id}>
                  <Link to={`/r/${slug}/g/${i.id}`} state={FROM_LIST} preventScrollReset>
                    <span className="shot">
                      <Pic src={i.image} pos={i.imagePos} />
                      <i>
                        <Check size={16} />
                      </i>
                    </span>
                    <strong>{i.name}</strong>
                    <small>{doneWord(i)}</small>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>
      {!!r.wishes.length && (
        <section className="band wishes-band">
          <div className="wrap">
            <h2>Messages for {r.hosts}</h2>
            <ul className="wishes">
              {wishes.map((w, i) => (
                <li key={i}>
                  <blockquote>{w.message}</blockquote>
                  <p>{w.name ?? 'Someone who’d rather not say'}</p>
                </li>
              ))}
            </ul>
            {r.wishes.length > wishes.length && (
              <Button kind="secondary" onClick={() => setAllWishes(true)}>
                Read all {r.wishes.length} messages
              </Button>
            )}
          </div>
        </section>
      )}
      {active && (
        <section className="wrap pass-on">
          <div>
            <h2>Who else would like to be part of this?</h2>
            <p className="muted">A few people giving a little each can cover something big.</p>
          </div>
          <ShareButtons text={withCode(shareText(r), slug)} url={url} onShare={shared} />
        </section>
      )}
      {open && (
        <GiftSheet
          key={`${open.id} ${given.all?.pending.length ?? 0}`}
          i={open}
          r={r}
          paying={given.all?.pending.find((p) => p.itemId === open.id)}
          promised={given.all?.reserved.find((p) => p.itemId === open.id)}
          onClose={() =>
            at.state === FROM_LIST ? nav(-1) : nav(`/r/${slug}`, { replace: true, preventScrollReset: true })
          }
          onChange={refresh}
        />
      )}
    </>
  );
}
/** Marks a gift opened from the list, so closing it and the phone's Back button do the same thing. */
const FROM_LIST = 'list';
const doneWord = (i: GuestItem) =>
  i.state === 'claimed'
    ? i.gifted
      ? 'Given'
      : 'Reserved by a guest'
    : i.pot
      ? i.pot.state === 'used'
        ? 'Paid for'
        : i.raised >= i.share || i.pot.topped
          ? 'Price covered'
          : 'Not collecting now'
      : i.orderStatus === 'delivered'
        ? 'Delivered'
        : i.orderStatus === 'dispatched'
          ? 'On its way'
          : 'Given';
/** What someone needs to know about a gift that can't be given right now. */
const pause = (i: GuestItem) =>
  i.state === 'reserved'
    ? 'Someone is paying for this now'
    : i.state === 'unavailable'
      ? 'Out of stock for now'
      : '';
const act = (i: GuestItem) =>
  i.state === 'funding'
    ? 'Chip in'
    : i.source !== 'partner'
      ? i.group
        ? 'Buy or chip in'
        : 'I’ll get this'
      : 'Give this';
const Price = ({ i }: { i: GuestItem }) => (
  <p>
    {i.price > 0 && i.source !== 'partner' && <span className="meta">About </span>}
    <span className="price">{i.price ? rwf(i.price) : 'Price not known'}</span>
    {i.qty > 1 && (
      <span className="meta">
        {i.source === 'partner'
          ? ` each, ${i.qty - i.gifted} of ${i.qty} still needed`
          : `${i.price ? ' each' : ''}, ${i.qty} of them`}
      </span>
    )}
  </p>
);
/** Where a gift comes from, in the same words everywhere, because it decides what giving it involves. */
const From = ({ i }: { i: GuestItem }) => {
  const I = i.source === 'partner' ? Truck : i.source === 'external' ? ExternalLink : HandHeart;
  return (
    <p className={`from is-${i.source}`}>
      <I size={15} aria-hidden />
      <span>
        {i.source === 'partner'
          ? `Delivered by ${i.seller}`
          : i.raised + i.held > 0 || i.pot?.topped
            ? `Not from our shops. ${i.source === 'external' ? `Sold by ${i.seller}` : i.seller ? `From ${i.seller}` : 'They’ll choose the seller'}`
            : i.group
              ? `Buy it yourself${i.seller ? ` from ${i.seller}` : ''}, or chip in`
              : `You buy it${i.seller ? ` from ${i.seller}` : ''} and bring it`}
      </span>
    </p>
  );
};
const Name = ({ i, slug }: { i: GuestItem; slug: string }) => (
  <h3>
    <Link to={`/r/${slug}/g/${i.id}`} state={FROM_LIST} preventScrollReset>
      {i.name}
    </Link>
  </h3>
);
/** A gift from another website often comes without a picture we may show, so its shop stands in for one. */
const Shot = ({ i }: { i: GuestItem }) =>
  i.image || i.source === 'partner' ? (
    <div className="shot">
      <Pic src={i.image} pos={i.imagePos} />
    </div>
  ) : (
    <div className="shot no-pic" aria-hidden>
      {i.source === 'custom' ? <HandHeart size={26} /> : <Store size={26} />}
      {i.source === 'external' && i.seller}
    </div>
  );
interface Shown {
  i: GuestItem;
  slug: string;
  live: boolean;
}
function Lead({ i, slug, live }: Shown) {
  return (
    <article className="gift lead-gift">
      <Shot i={i} />
      <div className="body">
        <p className="flag">
          {i.raised / i.share >= 0.5
            ? 'More than halfway'
            : i.raised
              ? 'Friends have started this'
              : 'What they’d love most'}
        </p>
        <Name i={i} slug={slug} />
        {i.note && <p className="note-q">“{i.note}”</p>}
        {i.raised > 0 ? <Raised raised={i.raised} total={i.share} held={i.held} tall /> : <Price i={i} />}
        {i.givers > 0 && (
          <p className="meta">{plural(i.givers, 'person has', 'people have')} given so far.</p>
        )}
        {live && (
          <p>
            <span className={btn()} aria-hidden>
              {act(i)}
            </span>
          </p>
        )}
      </div>
    </article>
  );
}
/** One gift in the list: what it is, what it costs, how far along it is, and a button. The rest is on the gift itself. */
function Card({ i, slug, live }: Shown) {
  const off = pause(i);
  return (
    <li className={`gift card ${off ? 'is-off' : ''}`}>
      <Shot i={i} />
      <div className="body">
        <Name i={i} slug={slug} />
        <Price i={i} />
        {i.note && <p className="note-q">“{i.note}”</p>}
        {i.raised > 0 && <Raised raised={i.raised} total={i.share} held={i.held} />}
      </div>
      {off ? (
        <p className="meta off">{off}</p>
      ) : (
        live && (
          <span className={btn('secondary', 'btn-s btn-block')} aria-hidden>
            {act(i)}
          </span>
        )
      )}
    </li>
  );
}
/** For people who'd rather not choose. It sits among the gifts, never above them, and says where the money can and can't go. */
function AnyCard({ r }: { r: GuestRegistry }) {
  return (
    <div className="any">
      <Gift size={30} aria-hidden />
      <div>
        <h3>Not sure what to choose?</h3>
        <p>
          Give any amount and let {r.hosts} put it towards anything on this list. It’s never paid to them as
          cash, and whatever isn’t used by {fullDate(r.any!.by)} comes back to you.
        </p>
      </div>
      <Link className={btn('leaf')} to={`/r/${r.slug}/give/any`}>
        Give any amount
      </Link>
    </div>
  );
}
const partsLeft = (i: GuestItem) => i.remaining > 0,
  siteOf = (u: string) => {
    try {
      return new URL(u).hostname.replace(/^www\./, '');
    } catch {
      return 'their website';
    }
  };
/** Everything needed to decide, with the button always in reach on a phone. The amount is chosen here, so checkout doesn't have to ask again. */
function GiftSheet({
  i,
  r,
  paying: unpaid,
  promised,
  onClose,
  onChange,
}: {
  i: GuestItem;
  r: GuestRegistry;
  paying?: Unfinished;
  promised?: Promised;
  onClose: () => void;
  onChange: () => void;
}) {
  const nav = useNavigate(),
    x = giveable(i),
    [way, setWay] = useState<Way>(() => startWay(x)),
    [claim, setClaim] = useState(false),
    pool = i.group && partsLeft(i),
    solo = i.source !== 'partner' && i.state === 'available' && !i.held,
    [how, setHow] = useState<'buy' | 'chip'>(solo && (!pool || i.price <= 50000) ? 'buy' : 'chip'),
    can = r.status === 'active' && canTake(i) && !unpaid,
    by = fullDate(i.decideBy ?? r.shortBy),
    shop = i.source === 'partner',
    due = dueFor(x, way),
    [error, setError] = useState(''),
    [big, setBig] = useState(false);
  const go = () => {
    if (way.kind === 'part') {
      const m = !due
        ? 'Choose or type an amount.'
        : due < x.min
          ? `The smallest amount is ${rwf(x.min)}.`
          : due > x.remaining
            ? `Only ${rwf(x.remaining)} is still needed.`
            : '';
      if (m) return setError(m);
    }
    nav(`/r/${r.slug}/give/${i.id}?${way.kind === 'whole' ? `qty=${way.qty}` : `amount=${due}`}`);
  };
  const nudge =
    i.raised > 0
      ? `We’re ${rwf(i.share - i.raised)} away from giving ${r.hosts} ${quoted(i.name)}. Can you add something?`
      : `Shall we give ${r.hosts} this together? ${i.name}, ${rwf(shop ? i.price : i.total)}.`;
  const paying = shop || (pool && how === 'chip'),
    from = i.seller || 'wherever you find it';
  const foot =
    !can || (!paying && !solo) ? undefined : paying ? (
      <Button className="btn-block" onClick={go}>
        {due ? `Continue with ${rwf(due)}` : 'Continue'}
      </Button>
    ) : claim ? undefined : (
      <Button className="btn-block" onClick={() => setClaim(true)}>
        {i.qty > 1 ? 'I’ll get some of these' : 'I’ll get this one'}
      </Button>
    );
  return (
    <>
      <Sheet title={i.name} onClose={onClose} wide foot={foot}>
        <div className="sheet-gift">
          {i.image ? (
            <button
              type="button"
              className="shot zoomable"
              aria-label={`See a bigger photo of ${i.name}`}
              onClick={() => setBig(true)}
            >
              <Pic src={i.image} pos={i.imagePos} eager />
              <i aria-hidden>
                <Maximize2 size={17} />
              </i>
            </button>
          ) : (
            <Shot i={i} />
          )}
          <div className="stack-s sheet-head">
            <Price i={i} />
            <From i={i} />
            {i.note && (
              <p className="note-q">
                “{i.note}” <span className="muted">{r.hosts}</span>
              </p>
            )}
          </div>
          <div className="stack sheet-rest">
            {i.state !== 'gifted' && (i.raised > 0 || i.held > 0) && (
              <div className="stack-s">
                <Raised raised={i.raised} total={i.share} held={i.held} tall />
                {i.qty > 1 && <p className="meta">Towards one of the {i.qty} they’d like.</p>}
                {unpaid && <Unpaid p={unpaid} onChange={onChange} />}
                {i.held > 0 && can && (
                  <p className="meta">{rwf(i.held)} more is being paid by another guest right now.</p>
                )}
              </div>
            )}
            {i.state === 'gifted' && i.pot && (
              <Note
                tone="good"
                title={
                  i.pot.state === 'used'
                    ? 'This gift has been paid for'
                    : i.raised >= i.share || i.pot.topped
                      ? 'The whole price is covered'
                      : 'This isn’t collecting any more'
                }
              >
                {i.pot.state === 'used'
                  ? i.pot.topped
                    ? `${r.hosts} added the last part.`
                    : 'Everyone who chipped in made it happen.'
                  : i.raised < i.share && !i.pot.topped
                    ? `${r.hosts} paused it for now.`
                    : `${r.hosts} will now tell us who to pay for it.`}{' '}
                You can still choose something else.
              </Note>
            )}
            {i.state === 'gifted' && !i.pot && (
              <Note tone="good" title="This gift has been given">
                {i.orderStatus && ORDER_STATUS[i.orderStatus as OrderStatus].guest}. You can still choose
                something else.
              </Note>
            )}
            {promised && i.state === 'claimed' ? (
              <Note
                tone="good"
                title={promised.status === 'bought' ? 'You got this one' : 'You’re getting this one'}
                action={
                  <Link className={btn('secondary', 'btn-s')} to={`/reserved/${promised.token}`}>
                    Open it
                  </Link>
                }
              >
                {promised.status === 'bought'
                  ? 'Thank you.'
                  : 'It has where to buy it, and how to get it to them.'}
              </Note>
            ) : (
              i.state === 'claimed' && (
                <Note
                  tone="good"
                  title={i.gifted ? 'This gift has been given' : 'Another guest is getting this'}
                >
                  You can still choose something else.
                </Note>
              )
            )}
            {i.state === 'reserved' && !unpaid && (
              <Note title="Someone is paying for this now">
                If they don’t finish, it opens up again within 15 minutes.
              </Note>
            )}
            {i.state === 'unavailable' && (
              <Note tone="warn" title="Out of stock for now">
                We don’t take payment until the shop has it again.
              </Note>
            )}
            {can && !shop && pool && solo && !claim && (
              <Choice
                name="How to give this"
                value={how}
                onValue={setHow}
                options={[
                  {
                    id: 'buy',
                    label: 'Buy it yourself',
                    hint: `You get it from ${from} and bring it to them.`,
                  },
                  {
                    id: 'chip',
                    label: 'Chip in towards it',
                    hint: 'Pay any part here. Others can add theirs.',
                  },
                ]}
              />
            )}
            {can && paying && (
              <HowMuch
                x={x}
                way={way}
                onWay={(w) => {
                  setWay(w);
                  setError('');
                }}
                error={error}
              />
            )}
            {can && !paying && !solo && (
              <Note title="Someone is giving towards this now">
                If they don’t finish, it opens up again within 15 minutes.
              </Note>
            )}
            {can &&
              !shop &&
              !paying &&
              solo &&
              (claim ? (
                <ClaimForm i={i} r={r} onDone={onChange} />
              ) : (
                <ol className="todo">
                  <li>Reserve it, so nobody buys it twice.</li>
                  <li>
                    Buy it from {from} and pay there.{' '}
                    {i.price ? 'The price here is an estimate.' : 'Ask them the price first.'}
                  </li>
                  <li>Get it to {r.hosts}. We’ll show you how.</li>
                </ol>
              ))}
            <div className="about">
              {i.description && <p>{i.description}</p>}
              <p className="muted small">
                {shop
                  ? `${stop(`Sold by ${i.seller}`)} ${stop(i.deliveryNote)}`
                  : can && paying
                    ? `We hold the money until the price is covered. Then ${r.hosts} tell us which seller to pay, we check the details and pay them directly. It’s never paid out as cash.`
                    : `This isn’t from one of our shops, so we don’t sell or deliver it.`}
                {can && paying && i.group && ` If the price isn’t covered by ${by}, everyone is refunded.`}
              </p>
              {i.url && (
                <a
                  className="link ask-friends"
                  href={i.url}
                  target="_blank"
                  rel="noopener noreferrer nofollow"
                >
                  <ExternalLink size={17} />
                  See it on {siteOf(i.url)}
                </a>
              )}
              {can && i.group && (
                <a
                  className="link ask-friends"
                  href={whatsapp(`${withCode(nudge, r.slug)}\n${giftUrl(r.slug, i.id)}`)}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  <WhatsAppIcon size={17} />
                  Ask friends to join in
                </a>
              )}
            </div>
          </div>
        </div>
      </Sheet>
      {big && (
        <Sheet title={i.name} wide onClose={() => setBig(false)}>
          <Pic className="whole" src={i.image} alt={i.name} eager />
        </Sheet>
      )}
    </>
  );
}
function ClaimForm({ i, r, onDone }: { i: GuestItem; r: GuestRegistry; onDone: () => void }) {
  const [name, setName] = useState(''),
    [contact, setContact] = useState(''),
    [qty, setQty] = useState(1),
    [message, setMsg] = useState(''),
    [anon, setAnon] = useState(false),
    a = useAction(),
    nav = useNavigate(),
    say = useToast();
  const go = (e: FormEvent) => {
    e.preventDefault();
    void a.run(async () => {
      const x = await api<{ token: string }>(`/r/${r.slug}/items/${i.id}/claim`, {
        name,
        contact,
        qty,
        message,
        anonymous: anon,
      });
      keepReservation(x.token);
      say('Reserved for you');
      onDone();
      nav(`/reserved/${x.token}`);
    });
  };
  return (
    <form className="stack" onSubmit={go} noValidate>
      {i.qty > 1 && (
        <div className="field">
          <label>How many will you get?</label>
          <Stepper value={qty} max={i.qty} onValue={setQty} />
          {qty < i.qty && <p className="hint">The other {i.qty - qty} stay on the list for someone else.</p>}
        </div>
      )}
      <Field label="Your name" error={a.field('name')}>
        <Input value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" />
      </Field>
      <Field
        label="Your phone number"
        hint={
          anon
            ? `${r.hosts} won’t see it. We keep it in case something goes wrong.`
            : `So ${r.hosts} can reach you if plans change. Other guests never see it.`
        }
        error={a.field('contact')}
      >
        <Input
          type="tel"
          inputMode="tel"
          autoComplete="tel"
          placeholder="078 812 3456"
          value={contact}
          onChange={(e) => setContact(e.target.value)}
        />
      </Field>
      <Field label={`A message for ${r.hosts}`} optional error={a.field('message')}>
        <Textarea rows={2} value={message} onChange={(e) => setMsg(e.target.value)} maxLength={400} />
      </Field>
      <Toggle checked={anon} onChange={setAnon} label="Don’t show my name" />
      {a.error && !a.error.fields.name && !a.error.fields.contact && <FormError error={a.error} />}
      <Button type="submit" busy={a.busy}>
        {qty > 1 ? 'Reserve these' : 'Reserve this gift'}
      </Button>
    </form>
  );
}
