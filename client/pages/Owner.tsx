import {
  ArrowLeft,
  Check,
  ChevronRight,
  Flag,
  MapPin,
  MoreHorizontal,
  Plus,
  Settings as SettingsIcon,
  Share2,
  Truck,
} from 'lucide-react';
import { type FormEvent, useEffect, useMemo, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router';
import { renderSVG } from 'uqr';
import {
  CENTRE,
  OCCASIONS,
  type OrderStatus,
  PRIORITIES,
  PRIVACY,
  SETTLE_DAYS,
  SETTLE_DAYS_NO_DATE,
  occasion,
  rwf,
} from '../../shared/domain';
import { api, host, useAction, useLoad } from '../lib/api';
import { ago, isPast, quoted, countdown, fullDate, plural, shortDate } from '../lib/format';
import { registryUrl, whatsapp } from '../lib/share';
import { useSession } from '../lib/session';
import { Catalogue, type Product } from '../ui/gifts';
import {
  Button,
  Choice,
  Confirm,
  CopyText,
  Empty,
  Failed,
  Field,
  FormError,
  Input,
  Note,
  Pic,
  Raised,
  Select,
  ShareButtons,
  Sheet,
  Skeleton,
  Status,
  Stepper,
  Tabs,
  Textarea,
  Toggle,
  WhatsAppIcon,
  btn,
  useToast,
} from '../ui/index';
import { Problem } from './Give';
import { Avatar, PhotoEditor, PhotoField } from '../ui/photo';
import { GiftForm, type OwnGift, OwnGifts, keepPhoto, newGift, toApi } from './OwnGift';
import { MoneyTab } from './Money';
import { GoalsTab, type OwnGoal, Pot, WhatAboutTheMoney } from './OwnerGoals';
import type { GuestItem } from './Registry';
interface Reg {
  id: string;
  slug: string;
  occasion: string;
  title: string;
  hosts: string;
  story: string;
  eventDate: string | null;
  cover: string;
  coverPos: string;
  privacy: 'public' | 'unlisted' | 'private';
  accessCode: string | null;
  status: string;
  shortfall: 'top_up' | 'refund';
  anyAmount: boolean;
  showOwner: boolean;
  handover: string;
  delivery: { name: string; phone: string; area: string; notes: string };
  stats: {
    items: number;
    fromShops: number;
    gifted: number;
    funding: number;
    raised: number;
    forGifts: number;
    forGoals: number;
    waiting: number;
    goals: number;
    goalsReached: number;
    goalsTarget: number;
    gifts: number;
    value: number;
    views: number;
    shares: number;
  };
}
interface Giver {
  id: string;
  name: string | null;
  contact: string;
  message: string;
  amount: number;
  whole: boolean;
  status: string;
  at: string;
  thanked: boolean;
  item: string;
  goal: boolean;
  kind: string;
}
interface Order {
  id: string;
  number: string;
  itemId: string;
  status: OrderStatus;
  holdReason: string | null;
  total: number;
  item: string;
  image: string;
  seller: string;
  at: string;
  note: string;
  events: { status: string; note: string; at: string }[];
}
type Full = Reg & {
  items: (GuestItem & {
    productId: string | null;
    holdReason: string | null;
    fund: OwnGoal | null;
    claim: { name: string | null; contact: string; status: string; at: string } | null;
  })[];
  goals: OwnGoal[];
  givers: Giver[];
  orders: Order[];
};
/** Gifts and goals are counted separately: one is things given, the other is money raised. */
function Facts({ s }: { s: Reg['stats'] }) {
  return (
    <dl className="facts">
      {(s.items > 0 || !s.goals) && (
        <div>
          <dd>
            {s.gifted} of {s.items}
          </dd>
          <dt>gifts given</dt>
        </div>
      )}
      {s.goals > 0 && (
        <div>
          <dd>
            {s.goalsReached} of {s.goals}
          </dd>
          <dt>{s.goals === 1 ? 'goal' : 'goals'} reached</dt>
        </div>
      )}
      {(s.items > 0 || !s.goals) && (
        <div>
          <dd>{rwf(s.forGifts)}</dd>
          <dt>towards gifts</dt>
        </div>
      )}
      {s.goals > 0 && (
        <div>
          <dd>{rwf(s.forGoals)}</dd>
          <dt>towards goals</dt>
        </div>
      )}
    </dl>
  );
}
function Profile({ onClose }: { onClose: () => void }) {
  const { session, refresh } = useSession(),
    u = session!.user!,
    [name, setName] = useState(u.name),
    [photo, setPhoto] = useState(u.photo),
    [pick, setPick] = useState(false),
    [pw, setPw] = useState(false),
    a = useAction(),
    say = useToast();
  if (pw) return <ChangePassword onBack={() => setPw(false)} onClose={onClose} />;
  return (
    <Sheet
      title="Your profile"
      onClose={onClose}
      foot={
        <Button
          busy={a.busy}
          onClick={() =>
            a.run(async () => {
              await api('/me/profile', { name, photo }, 'PATCH');
              await refresh();
              say('Profile saved');
              onClose();
            })
          }
        >
          Save
        </Button>
      }
    >
      <div className="stack">
        <div className="row">
          <Avatar photo={photo} name={name} size={84} />
          <div className="stack-s">
            <Button kind="secondary" className="btn-s" onClick={() => setPick(true)}>
              {photo ? 'Change photo' : 'Add a photo'}
            </Button>
            {photo && (
              <button className="link small" onClick={() => setPhoto('')}>
                Remove photo
              </button>
            )}
          </div>
        </div>
        <p className="muted small">
          This is a small picture of you. It appears beside the name of each registry you make, and never
          replaces a registry’s cover photo.
        </p>
        <Field label="Your name" error={a.field('name')}>
          <Input value={name} maxLength={80} onChange={(e) => setName(e.target.value)} />
        </Field>
        {a.error && !a.error.fields.name && <FormError error={a.error} />}
        <p>
          <button type="button" className="link" onClick={() => setPw(true)}>
            Change your password
          </button>
        </p>
      </div>
      {pick && <PhotoPick onPick={setPhoto} onClose={() => setPick(false)} />}
    </Sheet>
  );
}
function ChangePassword({ onBack, onClose }: { onBack: () => void; onClose: () => void }) {
  const [f, up] = useState({ current: '', next: '' }),
    a = useAction(),
    say = useToast();
  return (
    <Sheet
      title="Change your password"
      onClose={onClose}
      foot={
        <>
          <Button kind="quiet" onClick={onBack}>
            Back
          </Button>
          <Button type="submit" form="change-password" busy={a.busy}>
            Change password
          </Button>
        </>
      }
    >
      <form
        id="change-password"
        className="stack"
        onSubmit={(e) => {
          e.preventDefault();
          void a.run(async () => {
            await api('/auth/password', f);
            say('Password changed. Other devices are signed out.');
            onClose();
          });
        }}
      >
        <Field label="Current password" error={a.field('current')}>
          <Input
            type="password"
            autoComplete="current-password"
            value={f.current}
            onChange={(e) => up({ ...f, current: e.target.value })}
          />
        </Field>
        <Field label="New password" hint="At least 8 characters" error={a.field('next')}>
          <Input
            type="password"
            autoComplete="new-password"
            value={f.next}
            onChange={(e) => up({ ...f, next: e.target.value })}
          />
        </Field>
        {a.error && !Object.keys(a.error.fields).length && <FormError error={a.error} />}
      </form>
    </Sheet>
  );
}
/** A profile photo is cut square before it's stored, so it needs no position of its own. */
function PhotoPick({ onPick, onClose }: { onPick: (src: string) => void; onClose: () => void }) {
  const crop = async (src: string, pos: string) => {
    if (!src) return onPick('');
    const [x, y, z] = pos.split(' ').map(Number) as [number, number, number],
      im = new Image();
    im.src = src.startsWith('data:') ? src : host.asset(src);
    await im.decode();
    const n = Math.min(im.naturalWidth, im.naturalHeight) / z,
      c = document.createElement('canvas');
    c.width = c.height = 320;
    c.getContext('2d')!.drawImage(
      im,
      ((im.naturalWidth - n) * x) / 100,
      ((im.naturalHeight - n) * y) / 100,
      n,
      n,
      0,
      0,
      320,
      320,
    );
    onPick(
      (await api<{ url: string }>('/me/uploads?for=profile', { image: c.toDataURL('image/jpeg', 0.88) })).url,
    );
  };
  return (
    <PhotoEditor
      title="Your photo"
      value={{ src: '', pos: CENTRE }}
      usual=""
      ratio="1/1"
      round
      signedIn={false}
      gallery={false}
      onSave={(p) => crop(p.src, p.pos)}
      onClose={onClose}
    />
  );
}
export function MyRegistries() {
  const l = useLoad<Reg[]>('/me/registries'),
    { session } = useSession(),
    [me, setMe] = useState(false),
    u = session?.user;
  if (l.error) return <Failed error={l.error} retry={l.reload} />;
  return (
    <div className="wrap page">
      <div className="row between" style={{ marginBottom: 30 }}>
        <div className="row" style={{ gap: 16 }}>
          {u && (
            <button className="avatar-btn" aria-label="Your profile and photo" onClick={() => setMe(true)}>
              <Avatar photo={u.photo} name={u.name} size={60} />
            </button>
          )}
          <h1>Hello, {u?.name.split(' ')[0]}</h1>
        </div>
        <Link className="link" to="/given">
          Gifts you’ve given
        </Link>
      </div>
      {me && <Profile onClose={() => setMe(false)} />}
      {!l.data ? (
        <Skeleton n={2} kind="row" />
      ) : !l.data.length ? (
        <Empty
          img="/img/s/hero.jpg"
          title="Your first registry starts here"
          action={
            <Link className={btn()} to="/create">
              Create a registry
            </Link>
          }
        >
          Pick an occasion, add a few gifts or a goal, and share the link. It takes about five minutes.
        </Empty>
      ) : (
        <div className="stack" style={{ gap: 26 }}>
          {l.data.map((r) => {
            const left = r.eventDate ? countdown(r.eventDate) : null;
            return (
              <article className="my-reg" key={r.id}>
                <div className="cover">
                  <Pic src={r.cover} pos={r.coverPos} />
                </div>
                <div className="body">
                  <div>
                    <p className="muted small">
                      {occasion(r.occasion).label}
                      {r.eventDate && `, ${fullDate(r.eventDate)}`}
                      {left && ` (${left.toLowerCase()})`}
                    </p>
                    <h2>
                      <Link to={`/me/r/${r.id}`}>{r.title}</Link>
                    </h2>
                  </div>
                  <Facts s={r.stats} />
                  {r.stats.waiting > 0 && (
                    <Note
                      tone="warn"
                      action={
                        <Link className={btn('secondary', 'btn-s')} to={`/me/r/${r.id}?tab=money`}>
                          Choose
                        </Link>
                      }
                    >
                      {rwf(r.stats.waiting)} is waiting for you to choose what it’s for.
                    </Note>
                  )}
                  {!r.delivery.area && r.stats.fromShops > 0 && (
                    <Note
                      tone="warn"
                      action={
                        <Link className={btn('secondary', 'btn-s')} to={`/me/r/${r.id}?tab=settings`}>
                          Add address
                        </Link>
                      }
                    >
                      Shops can’t send gifts until you add a delivery address.
                    </Note>
                  )}
                  <div className="row">
                    <Link className={btn('primary', 'btn-s')} to={`/me/r/${r.id}`}>
                      Manage
                    </Link>
                    <Link className={btn('secondary', 'btn-s')} to={`/me/r/${r.id}?tab=share`}>
                      Share
                    </Link>
                    {r.status !== 'active' && <Status s={r.status} />}
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
type Tab = 'more' | 'gifts' | 'goals' | 'money' | 'thanks' | 'orders' | 'share' | 'settings';
export function ManageRegistry() {
  const { id } = useParams(),
    [sp, setSp] = useSearchParams(),
    l = useLoad<Full>(`/me/registries/${id}`),
    tab = (sp.get('tab') as Tab) || 'gifts',
    r = l.data;
  if (l.error) return <Failed error={l.error} retry={l.reload} />;
  if (!r)
    return (
      <div className="wrap page">
        <Skeleton n={5} kind="row" />
      </div>
    );
  const go = (t: Tab) => setSp(t === 'gifts' ? {} : { tab: t }, { replace: true }),
    toThank = r.givers.filter((g) => !g.thanked && ['confirmed', 'bought'].includes(g.status)).length,
    top = ['orders', 'share', 'settings', 'more'].includes(tab) ? 'more' : tab === 'goals' ? 'gifts' : tab,
    busy = r.orders.filter((o) =>
      ['fully_funded', 'awaiting_retailer', 'placed', 'dispatched'].includes(o.status),
    ).length,
    next =
      ['settings', 'share'].includes(tab) || (tab === 'money' && r.stats.waiting > 0)
        ? null
        : nextStep(r, toThank);
  if (tab === 'share' && sp.has('new'))
    return (
      <div className="wrap page">
        <Share r={r} isNew />
        <p style={{ marginTop: 34 }}>
          <Link className={btn('secondary')} to={`/me/r/${r.id}`}>
            Go to my registry
          </Link>
        </p>
      </div>
    );
  return (
    <div className="wrap page">
      <div className="own-head">
        <div className="row between" style={{ alignItems: 'flex-start' }}>
          <div>
            <Link className="link small" to="/me">
              All registries
            </Link>
            <h1 style={{ marginTop: 8 }}>{r.title}</h1>
          </div>
          <span className="row">
            <Link className={btn('secondary', 'btn-s')} to={`/r/${r.slug}`}>
              View as a guest
            </Link>
            <Link className={btn('leaf', 'btn-s')} to={`/me/r/${r.id}?tab=share`}>
              Share
            </Link>
          </span>
        </div>
        {top === 'gifts' && (r.stats.gifts > 0 || r.stats.raised > 0) && (
          <div className="stack-s">
            <Facts s={r.stats} />
            <p className="muted small">
              {plural(r.stats.gifts, 'gift or message', 'gifts and messages')} from guests,{' '}
              {plural(r.stats.views, 'visit')}, {plural(r.stats.shares, 'share')}
            </p>
          </div>
        )}
        {r.status === 'blocked' && (
          <Note tone="bad" title="This registry has been blocked">
            Guests can’t open it. Contact our team to find out why.
          </Note>
        )}
        {r.status === 'closed' && (
          <Note title="This registry is closed">
            Guests can see it but can’t give. You can reopen it in settings.
          </Note>
        )}
        {next && (
          <div className="next">
            <div>
              <p className="muted small">Do this next</p>
              <h2>{next.title}</h2>
              <p>{next.why}</p>
            </div>
            <Button onClick={() => go(next.tab)}>{next.act}</Button>
          </div>
        )}
      </div>
      <Tabs
        label="Registry sections"
        value={top}
        onValue={(t) => go(t)}
        tabs={[
          {
            id: 'gifts',
            label: 'Gifts',
            count: r.goals.filter((g) => ['reached', 'ended'].includes(g.state) && g.available > 0).length,
          },
          { id: 'money', label: 'Money', count: r.stats.waiting ? 1 : 0 },
          { id: 'thanks', label: 'Thank-yous', count: toThank },
          { id: 'more', label: 'More' },
        ]}
      />
      <div style={{ paddingTop: 30 }}>
        {top === 'more' && tab !== 'more' && (
          <p style={{ marginBottom: 20 }}>
            <button type="button" className="link row" style={{ gap: 6 }} onClick={() => go('more')}>
              <ArrowLeft size={17} />
              More
            </button>
          </p>
        )}
        {tab === 'more' && (
          <ul className="more-list">
            {(
              [
                [
                  'orders',
                  Truck,
                  'Orders',
                  busy ? `${plural(busy, 'order')} in progress` : 'Follow gifts from the shop to your door',
                ],
                ['share', Share2, 'Share', 'Your link, a message for WhatsApp, and a code to print'],
                ['goals', Flag, 'Goals', 'Money for something a shop can’t deliver'],
                ['settings', SettingsIcon, 'Settings', 'Photo, words, delivery address, and who can see it'],
              ] as const
            ).map(([id, I, t, d]) => (
              <li key={id}>
                <button type="button" onClick={() => go(id)}>
                  <I size={22} aria-hidden />
                  <span>
                    <strong>{t}</strong>
                    <small>{d}</small>
                  </span>
                  <ChevronRight size={20} aria-hidden />
                </button>
              </li>
            ))}
          </ul>
        )}
        {top === 'gifts' && (
          <div className="stack" style={{ gap: 54 }}>
            {tab === 'gifts' && (
              <div>
                <GiftsTab r={r} reload={l.reload} onMove={() => go('money')} onGoal={() => go('goals')} />
              </div>
            )}
            {(r.goals.length > 0 || tab === 'goals') && (
              <div>
                <GoalsTab r={r} reload={l.reload} onMove={() => go('money')} />
                {tab === 'goals' && (
                  <p style={{ marginTop: 30 }}>
                    <button type="button" className="link" onClick={() => go('gifts')}>
                      Back to the whole list
                    </button>
                  </p>
                )}
              </div>
            )}
          </div>
        )}
        {tab === 'money' && <MoneyTab id={r.id} onChange={l.reload} />}
        {tab === 'thanks' && <Thanks r={r} reload={l.reload} />}
        {tab === 'orders' && <Orders r={r} />}
        {tab === 'share' && <Share r={r} isNew={false} />}
        {tab === 'settings' && <Settings r={r} reload={l.reload} />}
      </div>
    </div>
  );
}
/** The one thing that would help most right now. Money and deliveries that are stuck come first. */
function nextStep(r: Full, toThank: number): { title: string; why: string; act: string; tab: Tab } | null {
  if (r.status !== 'active') return null;
  const ready = [...r.goals, ...r.items.flatMap((i) => (i.fund ? [{ ...i.fund, title: i.name }] : []))].find(
    (g) => (g.state === 'reached' || g.topped > 0) && g.available > 0,
  );
  if (!r.delivery.area && r.orders.some((o) => o.holdReason === 'address'))
    return {
      title: 'A paid gift is waiting for your address',
      why: 'The shop can’t send it until you say where. Guests never see it.',
      act: 'Add address',
      tab: 'settings',
    };
  if (r.stats.waiting)
    return {
      title: `${rwf(r.stats.waiting)} is waiting for you`,
      why: 'Choose which gift or goal it should go to. If you don’t, it goes back to the people who gave it.',
      act: 'Choose',
      tab: 'money',
    };
  if (ready)
    return {
      title: `${quoted(ready.title)} is covered`,
      why: 'Tell us who to pay, and we’ll check the details and pay them.',
      act: 'See it',
      tab: 'gifts',
    };
  if (!r.items.length && !r.goals.length)
    return {
      title: 'Add your first gifts',
      why: 'A mix of prices works best, so everyone finds something that suits them.',
      act: 'Go to your list',
      tab: 'gifts',
    };
  if (!r.delivery.area && r.stats.fromShops > 0)
    return {
      title: 'Say where gifts should be delivered',
      why: 'Only a shop with a gift to bring you sees it. Guests never do.',
      act: 'Add address',
      tab: 'settings',
    };
  if (!r.stats.shares && !r.stats.gifts)
    return {
      title: 'Send your link to a few people',
      why: 'Start with one group, like close family. They’ll help pass it on.',
      act: 'Share it',
      tab: 'share',
    };
  if (toThank)
    return {
      title: `Thank ${plural(toThank, 'person', 'people')}`,
      why: 'It takes one tap to open WhatsApp with a message ready.',
      act: 'See who',
      tab: 'thanks',
    };
  if (r.cover.startsWith('/img/'))
    return {
      title: 'Add a photo of yourselves',
      why: 'People give more easily when they recognise who it’s for.',
      act: 'Add a photo',
      tab: 'settings',
    };
  return null;
}
function GiftsTab({
  r,
  reload,
  onMove,
  onGoal,
}: {
  r: Full;
  reload: () => Promise<void>;
  onMove: () => void;
  onGoal: () => void;
}) {
  const [adding, setAdding] = useState(false),
    [edit, setEdit] = useState<Full['items'][number] | null>(null),
    say = useToast(),
    a = useAction();
  const on = useMemo(() => new Set(r.items.flatMap((i) => (i.productId ? [i.productId] : []))), [r.items]);
  const toggle = (p: Product) =>
    a.run(async () => {
      const ex = r.items.find((i) => i.productId === p.id);
      if (ex) await api(`/me/registries/${r.id}/items/${ex.id}`, undefined, 'DELETE');
      else await api(`/me/registries/${r.id}/items`, { source: 'partner', productId: p.id });
      say(ex ? `${p.name} removed` : `${p.name} added`);
      await reload();
    });
  const own = async (g: OwnGift) => {
    await api(`/me/registries/${r.id}/items`, { ...toApi(g), image: await keepPhoto(g.image) });
    say(`${g.name} added`);
    await reload();
  };
  if (adding)
    return (
      <div className="stack" style={{ gap: 24 }}>
        <div className="row between">
          <h2>Add gifts</h2>
          <Button onClick={() => setAdding(false)}>
            <Check size={18} />
            Done
          </Button>
        </div>
        <FormError
          error={
            a.error?.code === 'has_money'
              ? Object.assign(a.error, {
                  message:
                    'People have already contributed to that gift. Close this view and open the gift to remove it.',
                })
              : a.error
          }
        />
        <Catalogue picked={on} onPick={toggle} onGoal={onGoal} own={<OwnGifts onAdd={own} />} />
      </div>
    );
  return (
    <>
      <div className="row between" style={{ marginBottom: 10 }}>
        <h2>{r.items.length ? plural(r.items.length, 'gift') : 'Your list'}</h2>
        <Button onClick={() => setAdding(true)}>
          <Plus size={18} />
          Add gifts
        </Button>
      </div>
      {!r.items.length ? (
        <Empty title="No gifts yet" action={<Button onClick={() => setAdding(true)}>Choose gifts</Button>}>
          Aim for a mix of prices, so everyone finds something that suits them.
        </Empty>
      ) : (
        r.items.map((i) => (
          <div className="own-row" key={i.id}>
            <Pic src={i.image} pos={i.imagePos} />
            <div>
              <h3>{i.name}</h3>
              <p className="muted small">
                {i.price ? rwf(i.price) : 'Price not known'}
                {i.qty > 1 && ` × ${i.qty}`}
                {i.seller && `, ${i.seller}`}
              </p>
              {i.source !== 'partner' && (
                <p className="muted small">
                  {i.source === 'custom' ? 'Added by you' : 'From another website'}
                  {i.group ? ', to buy or chip in for' : ', for a guest to buy'}
                </p>
              )}
              <p style={{ marginTop: 4 }}>
                {i.fund && i.state === 'gifted' ? (
                  <Status s={i.fund.state === 'used' ? 'delivered' : 'pending'}>
                    {i.fund.state === 'used'
                      ? 'Seller paid'
                      : i.fund.state === 'reached' || i.fund.topped
                        ? 'Price covered'
                        : 'Not collecting'}
                  </Status>
                ) : i.state === 'gifted' ? (
                  <Status s={i.orderStatus ?? 'delivered'} />
                ) : i.state === 'claimed' ? (
                  <Status s="confirmed">{`${i.gifted ? 'Bought' : 'Reserved'} by ${i.claim?.name ?? 'a guest'}`}</Status>
                ) : i.state === 'unavailable' ? (
                  <Status s="hidden">Out of stock</Status>
                ) : i.state === 'reserved' ? (
                  <Status s="pending">Being paid for now</Status>
                ) : i.gifted > 0 ? (
                  <Status s="confirmed">
                    {i.gifted} of {i.qty} given
                  </Status>
                ) : (
                  <span className="muted small">
                    {PRIORITIES.find((p) => p.id === i.priority)?.label}
                    {i.source === 'partner' && !i.group && ', to be given whole'}
                  </span>
                )}
              </p>
            </div>
            <button className="icon-btn" aria-label={`Edit ${i.name}`} onClick={() => setEdit(i)}>
              <MoreHorizontal size={21} />
            </button>
            {i.claim && !i.gifted && <Claimed i={i} r={r} reload={reload} />}
            {i.fund && i.raised > 0 && (
              <div className="own-pot">
                <Raised raised={i.raised} total={i.share} held={i.held} />
                <Pot
                  g={i.fund}
                  seller={i.seller}
                  path={`/me/registries/${r.id}/goals`}
                  reload={reload}
                  onMove={onMove}
                />
              </div>
            )}
            {!i.fund && i.raised > 0 && i.state !== 'gifted' && (
              <div
                style={{ gridColumn: '1/-1', display: 'flex', gap: 20, flexWrap: 'wrap', alignItems: 'end' }}
              >
                <div style={{ flex: '1 1 260px', maxWidth: 520 }}>
                  <Raised raised={i.raised} total={i.share} held={i.held} />
                </div>
                {i.state === 'unavailable' || !i.remaining ? null : (
                  <Link className="link small" to={`/r/${r.slug}/give/${i.id}?amount=${i.remaining}`}>
                    Pay the rest yourself
                  </Link>
                )}
                <button className="link small" onClick={onMove}>
                  Move the money
                </button>
              </div>
            )}
          </div>
        ))
      )}
      {edit && <EditGift i={edit} r={r} onClose={() => setEdit(null)} reload={reload} />}
    </>
  );
}
/** A guest who says they'll buy something may forget. The owner can ask, or put the gift back on the list. */
function Claimed({ i, r, reload }: { i: Full['items'][number]; r: Full; reload: () => Promise<void> }) {
  const [sure, setSure] = useState(false),
    a = useAction(),
    say = useToast(),
    c = i.claim!;
  return (
    <div className="own-pot">
      <p className="muted small">
        Reserved {ago(c.at)}.{!c.name && ' They asked not to be named.'}
      </p>
      <div className="row" style={{ gap: '4px 18px' }}>
        {c.contact && (
          <a
            className="link small"
            target="_blank"
            rel="noopener noreferrer"
            href={whatsapp(
              `Muraho ${c.name}! Are you still able to get ${quoted(i.name)}? No worries if not. ${r.hosts}`,
              c.contact,
            )}
          >
            Ask {c.name} on WhatsApp
          </a>
        )}
        <button className="link small" onClick={() => setSure(true)}>
          Make it available again
        </button>
      </div>
      {sure && (
        <Confirm
          title="Make it available again?"
          yes="Make it available"
          busy={a.busy}
          error={a.error}
          onClose={() => setSure(false)}
          onYes={() =>
            void a.run(async () => {
              await api(`/me/registries/${r.id}/items/${i.id}/release`, {});
              await reload();
              say('Back on your list');
              setSure(false);
            })
          }
        >
          <p>
            Other guests can choose it again.{' '}
            {c.name
              ? `We can’t message ${c.name} for you, so let them know`
              : 'Do this if you’re sure nobody is bringing it'}
            , or you may end up with two.
          </p>
        </Confirm>
      )}
    </div>
  );
}
function EditGift({
  i,
  r,
  onClose,
  reload,
}: {
  i: Full['items'][number];
  r: Full;
  onClose: () => void;
  reload: () => Promise<void>;
}) {
  const fixed =
      i.raised + i.held > 0 || i.given > 0 || i.gifted > 0 || !['available', 'unavailable'].includes(i.state),
    [f, set] = useState({ priority: i.priority, note: i.note, qty: i.qty, group: i.group }),
    [ask, setAsk] = useState(false),
    a = useAction(),
    say = useToast(),
    [how, setHow] = useState<'refund' | 'keep'>('keep');
  const save = () =>
    a.run(async () => {
      await api(
        `/me/registries/${r.id}/items/${i.id}`,
        { priority: f.priority, note: f.note, ...(fixed ? {} : { qty: f.qty, group: f.group }) },
        'PATCH',
      );
      await reload();
      say('Saved');
      onClose();
    });
  const remove = () =>
    a.run(async () => {
      await api(`/me/registries/${r.id}/items/${i.id}${i.given ? `?money=${how}` : ''}`, undefined, 'DELETE');
      await reload();
      say('Gift removed');
      onClose();
    });
  if (!ask && i.source !== 'partner')
    return (
      <GiftForm
        edit
        start={newGift(i.source, {
          name: i.name,
          about: i.description,
          image: i.image,
          imagePos: i.imagePos,
          price: i.price || null,
          seller: i.seller,
          url: i.url ?? '',
          note: i.note,
          qty: i.qty,
          priority: i.priority,
          group: i.group,
        })}
        locked={{ taken: i.state === 'claimed', paid: i.raised + i.held }}
        onClose={onClose}
        foot={
          i.state !== 'claimed' &&
          !i.fund?.spent && (
            <Button
              kind="quiet"
              style={{ marginRight: 'auto', color: 'var(--bad)' }}
              onClick={() => setAsk(true)}
            >
              Remove
            </Button>
          )
        }
        onSave={async (g) => {
          const { source: _s, group, ...x } = toApi(g);
          await api(
            `/me/registries/${r.id}/items/${i.id}`,
            {
              ...x,
              image: await keepPhoto(g.image),
              group: i.raised + i.held > 0 || i.state === 'claimed' ? undefined : group,
            },
            'PATCH',
          );
          await reload();
          say('Saved');
        }}
      />
    );
  if (ask)
    return (
      <Confirm
        title={`Remove ${i.name}?`}
        yes="Remove gift"
        danger
        busy={a.busy}
        error={a.error}
        onYes={remove}
        onClose={() => setAsk(false)}
      >
        {i.given ? (
          <WhatAboutTheMoney raised={i.given} givers={i.givers} value={how} onValue={setHow} />
        ) : (
          <p>It will disappear from your registry straight away.</p>
        )}
      </Confirm>
    );
  return (
    <Sheet
      title={i.name}
      onClose={onClose}
      foot={
        <>
          {!(i.state === 'gifted' || i.gifted > 0) && (
            <Button
              kind="quiet"
              style={{ marginRight: 'auto', color: 'var(--bad)' }}
              onClick={() => setAsk(true)}
            >
              Remove
            </Button>
          )}
          <Button busy={a.busy} onClick={save}>
            Save
          </Button>
        </>
      }
    >
      <div className="stack">
        {fixed && <Note>Someone has already given towards this, so its price and quantity are fixed.</Note>}
        <Field label="How much would you love it?">
          <Select value={f.priority} onChange={(e) => set({ ...f, priority: e.target.value })}>
            {PRIORITIES.map((p) => (
              <option key={p.id} value={p.id}>
                {p.label}
              </option>
            ))}
          </Select>
        </Field>
        <Field
          label="Note for guests"
          optional
          hint="Size, colour, or why you’d love it."
          error={a.field('note')}
        >
          <Input value={f.note} maxLength={200} onChange={(e) => set({ ...f, note: e.target.value })} />
        </Field>
        {!fixed && (
          <div className="field">
            <label>How many?</label>
            <Stepper value={f.qty} onValue={(qty) => set({ ...f, qty, group: f.group })} />
          </div>
        )}
        {!fixed && (
          <Toggle
            checked={f.group}
            onChange={(group) => set({ ...f, group })}
            label="Let people give part of it"
            hint="From 500 RWF each, until it’s covered. Guests can still give it whole."
          />
        )}
        {a.error && !Object.keys(a.error.fields).length && <FormError error={a.error} />}
      </div>
    </Sheet>
  );
}
const ANY = 'Anything on the list';
function Thanks({ r, reload }: { r: Full; reload: () => Promise<void> }) {
  const list = r.givers,
    a = useAction();
  if (!list.length)
    return (
      <Empty
        title="No gifts yet"
        action={
          <Link className={btn('leaf')} to={`/me/r/${r.id}?tab=share`}>
            Share your registry
          </Link>
        }
      >
        As people give, they’ll appear here with their messages, so nobody misses a thank-you.
      </Empty>
    );
  const mark = (g: Giver, thanked: boolean) =>
    a.run(async () => {
      await api(`/me/registries/${r.id}/thanks/${g.id}`, { thanked });
      await reload();
    });
  const sorted = [...list].sort((x, y) => Number(x.thanked) - Number(y.thanked)),
    left = list.filter((g) => !g.thanked && ['confirmed', 'bought'].includes(g.status)).length;
  return (
    <>
      <h2 style={{ marginBottom: 6 }}>
        {left ? `${plural(left, 'person', 'people')} to thank` : 'Everyone’s been thanked'}
      </h2>
      <p className="muted" style={{ marginBottom: 12 }}>
        Only you can see who gave what.
      </p>
      {sorted.map((g) => {
        const live = ['confirmed', 'bought'].includes(g.status);
        return (
          <div key={g.id} className={`giver ${g.thanked ? 'is-thanked' : ''}`}>
            <div>
              <h3>{g.name ?? 'Someone who’d rather not say'}</h3>
              <p>
                {g.kind === 'external'
                  ? `${g.status === 'bought' ? 'Bought you' : 'Is getting you'} ${quoted(g.item)}`
                  : g.item === ANY
                    ? `Gave you ${rwf(g.amount)} for anything on your list`
                    : g.whole
                      ? `Gave you ${quoted(g.item)}, ${rwf(g.amount)}`
                      : `Gave ${rwf(g.amount)} towards ${quoted(g.item)}`}
                , {ago(g.at)}
              </p>
              {g.message && <blockquote>{g.message}</blockquote>}
              {!live && g.status !== 'reserved' && (
                <p style={{ marginTop: 6 }}>
                  <Status s={g.status} />
                </p>
              )}
            </div>
            {live && (
              <div className="row">
                {g.name && !g.thanked && (
                  <a
                    className={btn('leaf', 'btn-s')}
                    target="_blank"
                    rel="noopener noreferrer"
                    href={whatsapp(
                      `Murakoze cyane, ${g.name}! Thank you so much for ${g.item === ANY ? 'your gift' : `${g.goal ? 'helping me with ' : ''}${quoted(g.item)}`}. ${r.hosts}`,
                      g.contact,
                    )}
                    onClick={() => void mark(g, true)}
                  >
                    <WhatsAppIcon size={17} />
                    Say thank you
                  </a>
                )}
                <Button
                  kind={g.thanked ? 'quiet' : 'secondary'}
                  className="btn-s"
                  onClick={() => mark(g, !g.thanked)}
                >
                  {g.thanked ? (
                    <>
                      <Check size={16} />
                      Thanked
                    </>
                  ) : (
                    'Mark as thanked'
                  )}
                </Button>
              </div>
            )}
          </div>
        );
      })}
    </>
  );
}
function Orders({ r }: { r: Full }) {
  const [help, setHelp] = useState<Order | null>(null);
  if (!r.orders.length)
    return (
      <Empty title="No orders yet">
        When a gift is given, you can follow it here from the shop to your door.
      </Empty>
    );
  return (
    <>
      <h2 style={{ marginBottom: 14 }}>From the shop to your door</h2>
      {r.orders.map((o) => (
        <div className="own-row" key={o.id}>
          <Pic src={o.image} />
          <div>
            <h3>{o.item}</h3>
            <p className="muted small">
              {o.number}, {o.seller}, {rwf(o.total)}
            </p>
            <p style={{ marginTop: 5 }}>
              <Status s={o.status} /> <span className="muted small">{shortDate(o.at)}</span>
            </p>
            {o.status === 'fully_funded' && (
              <p className="small" style={{ marginTop: 4 }}>
                {o.holdReason === 'address'
                  ? 'Waiting for your delivery address.'
                  : 'The shop is short of stock. We’re on it.'}
              </p>
            )}
            {o.status === 'cancelled' && (
              <p className="small" style={{ marginTop: 4 }}>
                {o.note}. People who asked for it are refunded, and anything you may still use is on your{' '}
                <Link className="link" to={`/me/r/${r.id}?tab=money`}>
                  Money tab
                </Link>
                .
              </p>
            )}
            {o.status === 'dispatched' && o.events.at(-1)?.note && (
              <p className="small" style={{ marginTop: 4 }}>
                {o.events.at(-1)!.note}
              </p>
            )}
          </div>
          {['placed', 'dispatched', 'delivered', 'awaiting_retailer'].includes(o.status) && (
            <button className="link small" onClick={() => setHelp(o)}>
              Get help
            </button>
          )}
        </div>
      ))}
      {help && (
        <Problem
          path={`/me/registries/${r.id}/orders/${help.id}/problem`}
          topics={['It hasn’t arrived', 'It arrived damaged', 'It’s the wrong item', 'Something else']}
          onClose={() => setHelp(null)}
          onDone={() => {}}
        />
      )}
    </>
  );
}
function Share({ r, isNew }: { r: Full; isNew: boolean }) {
  const url = registryUrl(r.slug),
    svg = useMemo(() => renderSVG(url, { border: 1, blackColor: '#241d1a', whiteColor: '#ffffff' }), [url]),
    [text, setText] = useState(
      `${r.title}: ${r.items.length || !r.goals.length ? 'here’s the gift registry. Give a whole gift, or any part of one.' : 'here’s what would help most. Any amount makes a difference.'}`,
    ),
    full = r.privacy === 'private' ? `${text}\nCode: ${r.accessCode}` : text;
  return (
    <div className="share-panel">
      <div className="stack">
        {isNew ? (
          <>
            <h1 style={{ fontSize: 'clamp(36px,6vw,54px)' }}>It’s ready. Send it out!</h1>
            <p className="lead">
              {r.privacy === 'public'
                ? 'People can find it by searching, but most will come from your link.'
                : 'Nobody can open it until you send them the link.'}{' '}
              Start with one group, like close family.
            </p>
          </>
        ) : (
          <h2>Share your registry</h2>
        )}
        {!r.items.length && !r.goals.length && (
          <Note tone="warn" title="Your list is empty">
            Add a few gifts or a goal first, so guests have something to choose.
          </Note>
        )}
        {isNew && !r.delivery.area && r.stats.fromShops > 0 && (
          <Note
            title="Where should gifts be delivered?"
            action={
              <Link className={btn('secondary', 'btn-s')} to={`/me/r/${r.id}?tab=settings`}>
                Add address
              </Link>
            }
          >
            You can do it later, but a shop can’t send a gift without it. Guests never see it.
          </Note>
        )}
        <div className="chat">
          {r.privacy !== 'private' && <Pic src={r.cover} pos={r.coverPos} />}
          <p>
            {full}
            {'\n'}
            <span style={{ color: '#1d5f86' }}>{url}</span>
          </p>
        </div>
        <Field label="Your message">
          <Textarea value={text} onChange={(e) => setText(e.target.value)} />
        </Field>
        <ShareButtons
          text={full}
          url={url}
          onShare={() => void api(`/r/${r.slug}/shared`, {}).catch(() => {})}
        />
      </div>
      <div className="stack">
        <div className="field">
          <label>Link</label>
          <div className="urlbox">
            <code>{url}</code>
            <CopyText value={url} label="Copy link" />
          </div>
        </div>
        {r.privacy === 'private' && (
          <div className="field">
            <label>Access code</label>
            <p className="hint">Guests need this as well as the link.</p>
            <div className="urlbox">
              <code style={{ letterSpacing: '.12em', fontWeight: 700 }}>{r.accessCode}</code>
              <CopyText value={r.accessCode ?? ''} label="Copy code" />
            </div>
          </div>
        )}
        <div className="qr">
          <div dangerouslySetInnerHTML={{ __html: svg }} style={{ display: 'contents' }} />
          <p className="small">For printed invitations. Guests point their camera at it.</p>
        </div>
      </div>
    </div>
  );
}
/** Gifts guests buy themselves have no courier, so the owner says once how they should arrive. */
function Handover({ r, patch, busy }: { r: Full; patch: (v: string) => Promise<unknown>; busy: boolean }) {
  const [v, set] = useState(r.handover);
  return (
    <form
      className="sec stack"
      onSubmit={(e) => {
        e.preventDefault();
        void patch(v);
      }}
    >
      <h2>If someone buys a gift themselves</h2>
      <Field
        label="How should it reach you?"
        optional
        hint="A guest who reserves a gift sees this, so leave out gate codes and anything private."
      >
        <Textarea
          rows={2}
          maxLength={300}
          value={v}
          placeholder="Bring it on the day, or leave it with my sister at her shop in Remera."
          onChange={(e) => set(e.target.value)}
        />
      </Field>
      <p>
        <Button type="submit" kind="secondary" busy={busy}>
          Save
        </Button>
      </p>
    </form>
  );
}
function Settings({ r, reload }: { r: Full; reload: () => Promise<void> }) {
  const say = useToast(),
    d = useAction(),
    s = useAction(),
    p = useAction(),
    [dl, setDl] = useState(r.delivery),
    [f, set] = useState({
      title: r.title,
      hosts: r.hosts,
      occasion: r.occasion,
      eventDate: r.eventDate ?? '',
      story: r.story,
    }),
    [close, setClose] = useState(false);
  useEffect(() => setDl(r.delivery), [r.id]); // eslint-disable-line
  const patch = (a: typeof d, body: unknown, msg: string) =>
    a.run(async () => {
      await api(`/me/registries/${r.id}`, body, 'PATCH');
      await reload();
      say(msg);
    });
  const sub = (fn: () => void) => (e: FormEvent) => {
    e.preventDefault();
    fn();
  };
  return (
    <div className="duo">
      <div className="stack-l">
        <section className="sec stack">
          <h2>Cover photo</h2>
          <PhotoField
            bare
            label="Cover photo"
            hint="A photo of you works best, because guests recognise it. Only this registry uses it. Your profile photo and your other registries stay as they are."
            value={{ src: r.cover, pos: r.coverPos }}
            usual={`/img/s/${occasion(r.occasion).cover}.jpg`}
            signedIn
            onChange={async (x) => {
              await api(`/me/registries/${r.id}`, { cover: x.src, coverPos: x.pos }, 'PATCH');
              await reload();
              say('Cover updated');
            }}
            caption={() => (
              <div className="frame-title">
                <b>{r.title}</b>
              </div>
            )}
          />
        </section>
        <form className="sec stack" onSubmit={sub(() => void patch(d, { delivery: dl }, 'Address saved'))}>
          <h2 className="row">
            <MapPin size={24} />
            Delivery
          </h2>
          <p className="muted">Shared with a shop only when it has a gift to bring you.</p>
          <div className="two">
            <Field label="Who should they ask for?" error={d.field('delivery.name')}>
              <Input value={dl.name} onChange={(e) => setDl({ ...dl, name: e.target.value })} />
            </Field>
            <Field label="Phone" error={d.field('delivery.phone')}>
              <Input
                type="tel"
                value={dl.phone}
                onChange={(e) => setDl({ ...dl, phone: e.target.value })}
                placeholder="078 812 3456"
              />
            </Field>
          </div>
          <Field label="Address" hint="Street or landmark, sector and city" error={d.field('delivery.area')}>
            <Input
              value={dl.area}
              onChange={(e) => setDl({ ...dl, area: e.target.value })}
              placeholder="KG 11 Ave, Kimironko, Kigali"
            />
          </Field>
          <Field label="Directions" optional error={d.field('delivery.notes')}>
            <Input
              value={dl.notes}
              onChange={(e) => setDl({ ...dl, notes: e.target.value })}
              placeholder="Green gate opposite the pharmacy"
            />
          </Field>
          {d.error && !Object.keys(d.error.fields).length && <FormError error={d.error} />}
          <p>
            <Button type="submit" busy={d.busy}>
              Save address
            </Button>
          </p>
        </form>
        <form className="sec stack" onSubmit={sub(() => void patch(s, f, 'Details saved'))}>
          <h2>Details</h2>
          <Field label="Title" error={s.field('title')}>
            <Input value={f.title} maxLength={80} onChange={(e) => set({ ...f, title: e.target.value })} />
          </Field>
          <div className="two">
            <Field label="Who are the gifts for?" error={s.field('hosts')}>
              <Input value={f.hosts} maxLength={80} onChange={(e) => set({ ...f, hosts: e.target.value })} />
            </Field>
            <Field
              label="Date"
              optional
              hint={
                isPast(f.eventDate) && f.eventDate !== r.eventDate
                  ? 'That day has already passed. Is it right?'
                  : undefined
              }
            >
              <Input
                type="date"
                value={f.eventDate}
                onChange={(e) => set({ ...f, eventDate: e.target.value })}
              />
            </Field>
          </div>
          <Field label="Occasion">
            <Select value={f.occasion} onChange={(e) => set({ ...f, occasion: e.target.value })}>
              {OCCASIONS.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.label}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="A few words for your guests" optional error={s.field('story')}>
            <Textarea
              rows={5}
              maxLength={1200}
              value={f.story}
              onChange={(e) => set({ ...f, story: e.target.value })}
            />
          </Field>
          {s.error && !Object.keys(s.error.fields).length && <FormError error={s.error} />}
          <p>
            <Button type="submit" busy={s.busy}>
              Save details
            </Button>
          </p>
        </form>
      </div>
      <div className="stack-l">
        <section className="sec stack">
          <h2>Who can see it</h2>
          <Choice
            name="Privacy"
            value={r.privacy}
            onValue={(privacy) => void patch(p, { privacy }, 'Privacy updated')}
            options={PRIVACY.map((x) => ({ id: x.id, label: x.label, hint: x.hint }))}
          />
          {r.privacy === 'private' && (
            <p>
              Code: <strong style={{ letterSpacing: '.1em' }}>{r.accessCode}</strong>{' '}
              <button
                className="link small"
                onClick={() =>
                  void patch(p, { newCode: true }, 'New code created. The old one no longer works.')
                }
              >
                Make a new code
              </button>
            </p>
          )}
          <Toggle
            checked={r.showOwner}
            disabled={p.busy}
            onChange={(showOwner) => void patch(p, { showOwner }, 'Saved')}
            label="Show my name as the organiser"
            hint="Guests see the name and photo on your account. It helps them trust the link."
          />
        </section>
        <section className="sec stack">
          <h2>Open gifts</h2>
          <Toggle
            checked={r.anyAmount}
            disabled={p.busy}
            onChange={(anyAmount) => void patch(p, { anyAmount }, 'Saved')}
            label="Let guests give any amount and leave the choice to you"
            hint="You put it towards anything on your list. It isn’t paid out as cash, and what you don’t use goes back to them."
          />
        </section>
        <Handover r={r} patch={(handover) => patch(p, { handover }, 'Saved')} busy={p.busy} />
        <section className="sec stack">
          <h2>If a shared gift falls short</h2>
          <Choice
            name="Shortfall"
            value={r.shortfall}
            onValue={(shortfall) => void patch(p, { shortfall }, 'Saved')}
            options={[
              {
                id: 'top_up',
                label: 'I may pay the last part',
                hint: 'You can do that from the Gifts tab at any time.',
              },
              {
                id: 'refund',
                label: 'I won’t add to it',
                hint: 'Guests know that a gift has to be covered in full.',
              },
            ]}
          />
          <p className="muted small">
            Guests see this before they pay. Either way, a gift that’s still short{' '}
            {r.eventDate
              ? `${SETTLE_DAYS} days after your event`
              : `${SETTLE_DAYS_NO_DATE} days after the first person gives`}{' '}
            is refunded to everyone. We’ll remind you a week before.
          </p>
        </section>
        <section className="sec stack">
          <h2>{r.status === 'closed' ? 'Reopen' : 'Close'} the registry</h2>
          <p className="muted">
            {r.status === 'closed'
              ? 'Guests will be able to give again.'
              : 'Guests can still look, but can’t give. Orders in progress carry on.'}
          </p>
          <p>
            <Button
              kind="secondary"
              busy={p.busy}
              disabled={r.status === 'blocked'}
              onClick={() =>
                r.status === 'closed'
                  ? void patch(p, { status: 'active' }, 'Registry reopened')
                  : setClose(true)
              }
            >
              {r.status === 'closed' ? 'Reopen registry' : 'Close registry'}
            </Button>
          </p>
          <FormError error={p.error} />
        </section>
      </div>
      {close && (
        <Confirm
          title="Close this registry?"
          yes="Close registry"
          busy={p.busy}
          error={p.error}
          onClose={() => setClose(false)}
          onYes={() => void patch(p, { status: 'closed' }, 'Registry closed').then(() => setClose(false))}
        >
          <p>
            Guests won’t be able to give any more gifts.{' '}
            {r.stats.funding
              ? `${plural(r.stats.funding, 'shared gift is', 'shared gifts are')} still short of the total, and you can finish or remove ${r.stats.funding === 1 ? 'it' : 'them'} first.`
              : 'You can reopen it later.'}
          </p>
        </Confirm>
      )}
    </div>
  );
}
