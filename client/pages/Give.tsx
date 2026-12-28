import { ArrowLeft, Check, Clock, Lock, X } from 'lucide-react';
import { type FormEvent, useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router';
import {
  MIN_CONTRIBUTION,
  MIN_GOAL_CONTRIBUTION,
  ORDER_STATUS,
  type OrderStatus,
  PAY_METHODS,
  type Preference,
  rwf,
} from '../../shared/domain';
import { ApiError, api, useAction, useLoad } from '../lib/api';
import { fullDate, quoted, shortDate, stop } from '../lib/format';
import { cancelPayment, keepReceipt, keepReservation, useGiven } from '../lib/given';
import { useSession } from '../lib/session';
import { giftUrl, registryUrl, whatsapp, withCode } from '../lib/share';
import {
  Button,
  Choice,
  CopyText,
  Empty,
  Failed,
  Field,
  FormError,
  Input,
  Mark,
  Note,
  Pic,
  Raised,
  Select,
  Sheet,
  Skeleton,
  Status,
  TestTag,
  Textarea,
  Toggle,
  WhatsAppIcon,
  btn,
  useToast,
} from '../ui/index';
import { host } from '../lib/api';
import { type GoalFull, goalUrl } from './Goal';
import type { GuestRegistry } from './Registry';
import { CodeGate, Unpaid, giveable } from './Registry';
import { type Giveable, HowMuch, type Way, dueFor, restOk, startWay, wholeOk } from '../ui/amount';
const GIVER = 'impano:giver';
const remembered = () => {
  try {
    return JSON.parse(localStorage.getItem(GIVER) ?? '{}') as {
      name?: string;
      phone?: string;
      method?: string;
    };
  } catch {
    return {};
  }
};
/** If a payment is declined, the message shouldn't have to be written twice. Cleared once a payment succeeds. */
const DRAFT = 'impano:giving';
const unsent = (slug: string) => {
  try {
    const d = JSON.parse(sessionStorage.getItem(DRAFT) ?? '{}');
    return d.slug === slug
      ? (d as { message?: string; anonymous?: boolean; preference?: Preference; reach?: string })
      : {};
  } catch {
    return {};
  }
};
/** What's being paid for, whichever kind it is. */
interface Target {
  goal: boolean;
  /** Not from a partner shop: the money waits in a pot until the owner names who to pay. */ own: boolean;
  id: string;
  name: string;
  image: string;
  pos?: string;
  give: Giveable;
  share: number;
  total: number;
  open: boolean;
  seller: string;
  deliveryNote: string;
  hosts: string;
  title: string;
  back: string;
  path: string;
  privateGoal: boolean;
  /** Money for the owner to place, rather than for one thing. */ any?: boolean;
  /** When a part of a gift is refunded if the rest never comes. Goals say this themselves. */ by: string;
}
export default function Give() {
  const { slug = '', gift = '' } = useParams(),
    goal = gift.startsWith('gl_'),
    l = useLoad<any>(goal ? `/r/${slug}/goals/${gift}` : `/r/${slug}`),
    { session } = useSession(),
    given = useGiven(!!session?.user),
    unpaid = given.all?.pending.find((p) => p.itemId === gift);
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
  if (!l.data || (!given.all && !given.error))
    return (
      <div className="wrap page">
        <Skeleton n={3} kind="row" />
      </div>
    );
  let x: Target | null = null;
  const any = gift === 'any';
  if (goal) {
    const { goal: g, registry: r } = l.data as GoalFull;
    x = {
      goal,
      own: false,
      id: g.id,
      name: g.title,
      image: g.image,
      pos: g.imagePos,
      give: {
        goal,
        parts: true,
        several: false,
        price: g.target,
        left: 0,
        given: g.raised + g.held,
        remaining: g.remaining,
        min: Math.min(MIN_GOAL_CONTRIBUTION, g.remaining),
      },
      share: g.target,
      total: g.target,
      open: r.status === 'active' && g.state === 'open' && g.remaining > 0,
      seller: '',
      deliveryNote: '',
      hosts: r.hosts,
      title: r.title,
      back: `/r/${slug}/goal/${g.id}`,
      path: `/r/${slug}/goals/${g.id}/give`,
      privateGoal: g.visibility === 'private',
      by: '',
    };
  } else if (any) {
    const r = l.data as GuestRegistry;
    if (r.any)
      x = {
        goal: false,
        own: false,
        any,
        id: 'any',
        name: 'Anything on the list',
        image: r.cover,
        pos: r.coverPos,
        give: {
          goal: true,
          loose: true,
          parts: true,
          several: false,
          price: r.any.most,
          left: 0,
          given: 0,
          remaining: r.any.most,
          min: MIN_CONTRIBUTION,
        },
        share: r.any.most,
        total: r.any.most,
        open: r.status === 'active' && r.any.most >= MIN_CONTRIBUTION,
        seller: '',
        deliveryNote: '',
        hosts: r.hosts,
        title: r.title,
        back: `/r/${slug}`,
        path: `/r/${slug}/any/give`,
        privateGoal: false,
        by: r.any.by,
      };
  } else {
    const r = l.data as GuestRegistry,
      i = r.items.find((y) => y.id === gift);
    if (i)
      x = {
        goal,
        own: i.source !== 'partner',
        id: i.id,
        name: i.name,
        image: i.image,
        pos: i.imagePos,
        give: giveable(i),
        share: i.share,
        total: i.total,
        open:
          (i.source === 'partner' || (i.group && i.remaining > 0)) &&
          ['available', 'funding'].includes(i.state) &&
          r.status === 'active',
        seller: i.seller,
        deliveryNote: i.deliveryNote,
        hosts: r.hosts,
        title: r.title,
        back: `/r/${slug}/g/${i.id}`,
        path: `/r/${slug}/items/${i.id}/gift`,
        privateGoal: false,
        by: i.decideBy ?? r.shortBy,
      };
  }
  if (unpaid)
    return (
      <div className="wrap narrow page stack-l">
        <h1>Carry on where you left off</h1>
        <Unpaid
          p={unpaid}
          onChange={() => {
            void l.reload();
            void given.reload();
          }}
        />
        <p>
          <Link className="link" to={`/r/${slug}`}>
            Back to {unpaid.title}
          </Link>
        </p>
      </div>
    );
  if (!x)
    return (
      <Empty
        title={any ? 'This registry isn’t taking open gifts' : 'We can’t find that gift'}
        action={
          <Link className={btn()} to={`/r/${slug}`}>
            See the registry
          </Link>
        }
      >
        {any
          ? 'You can still choose something from the list.'
          : 'It may have been taken off the list. Everything else is still there.'}
      </Empty>
    );
  if (!x.open)
    return (
      <Empty
        title={goal ? 'This goal isn’t collecting now' : 'This gift has just gone'}
        action={
          <Link className={btn()} to={`/r/${slug}`}>
            See the registry
          </Link>
        }
      >
        {goal
          ? 'It may have been reached, or someone is paying the last part. Nothing has been charged.'
          : 'Someone else is giving it, or it’s out of stock. Nothing has been charged.'}
      </Empty>
    );
  return <Checkout x={x} slug={slug} reload={l.reload} />;
}
function Checkout({ x, slug, reload }: { x: Target; slug: string; reload: () => Promise<void> }) {
  const [sp] = useSearchParams(),
    nav = useNavigate(),
    { session } = useSession();
  const old = useRef(remembered()).current,
    draft = useRef(unsent(slug)).current;
  // The amount is usually chosen already, on the gift itself. Then it's shown rather than asked again.
  const asked = Math.floor(Number(sp.get('amount')) || 0),
    units = Math.floor(Number(sp.get('qty')) || 0),
    g = x.give;
  const chosen: Way | null =
    asked > 0 && g.parts && asked <= g.remaining
      ? asked === g.remaining && restOk(g)
        ? { kind: 'rest' }
        : { kind: 'part', amount: asked }
      : units > 0 && wholeOk(g)
        ? { kind: 'whole', qty: Math.min(units, g.left) }
        : null;
  const [way, setWay] = useState<Way>(() => chosen ?? startWay(g)),
    [picking, setPicking] = useState(!chosen && (x.any || x.goal || g.parts || g.left > 1)),
    [f, set] = useState({
      name: old.name ?? '',
      message: draft.message ?? '',
      anonymous: draft.anonymous ?? false,
      /** The careful answer is the one nobody has to think about. Letting the money move is something a person chooses. */ preference:
        (draft.preference ?? 'specific') as Preference,
      method: old.method ?? 'momo',
      phone: old.phone ?? '',
      reach: draft.reach ?? '',
    }),
    [consent, setConsent] = useState(false),
    again = sp.has('again');
  const a = useAction(),
    up = (y: Partial<typeof f>) => set((o) => ({ ...o, ...y })),
    form = useRef<HTMLFormElement>(null),
    m = PAY_METHODS.find((y) => y.id === f.method)!,
    it = quoted(x.name);
  useEffect(() => {
    if (a.error?.fields && Object.keys(a.error.fields).length) {
      if (a.error.fields.amount) setPicking(true);
      requestAnimationFrame(() => form.current?.querySelector<HTMLElement>('[aria-invalid]')?.focus());
    }
  }, [a.error]);
  const due = dueFor(g, way),
    whole = way.kind === 'whole',
    share = x.goal ? x.total : x.share,
    one = g.several;
  const submit = (e: FormEvent) => {
    e.preventDefault();
    void a.run(async () => {
      // Everything that's missing is pointed out together, rather than one thing per try.
      const gaps: Record<string, string> = {};
      if (!due) gaps.amount = 'Choose or type an amount.';
      if (!f.name.trim()) gaps.name = 'Tell them who it’s from.';
      if (m.needsPhone && !f.phone.trim()) gaps.phone = 'Enter the number you’ll pay from.';
      if (Object.keys(gaps).length) throw new ApiError(422, 'invalid', '', gaps);
      try {
        localStorage.setItem(GIVER, JSON.stringify({ name: f.name, phone: f.phone, method: f.method }));
        sessionStorage.setItem(
          DRAFT,
          JSON.stringify({
            slug,
            message: f.message,
            anonymous: f.anonymous,
            preference: f.preference,
            reach: f.reach,
          }),
        );
      } catch {
        /* not essential */
      }
      try {
        const y = await api<{ token: string; next: string | null }>(x.path, {
          ...f,
          reach: m.needsPhone ? '' : f.reach,
          qty: whole ? way.qty : 1,
          amount: whole ? undefined : due,
          expect: due,
          contact: m.needsPhone && !f.anonymous ? f.phone : '',
        });
        keepReceipt(y.token);
        nav(y.next ?? `/receipt/${y.token}`);
      } catch (err: any) {
        if (['gone', 'held', 'too_much', 'too_many', 'changed', 'whole_only'].includes(err.code)) {
          setPicking(true);
          void reload();
        }
        if (err.fields?.preference) setConsent(true);
        throw err;
      }
    });
  };
  const other =
    a.error && !['name', 'phone', 'reach', 'amount', 'message', 'preference'].some((k) => a.error!.fields[k]);
  const sum = whole
    ? one
      ? way.qty > 1
        ? `${way.qty} whole ones`
        : 'A whole one'
      : 'The whole gift'
    : way.kind === 'rest'
      ? x.own && !g.given
        ? 'The whole gift'
        : 'Everything that’s left'
      : one
        ? 'Part of one'
        : x.any
          ? 'For anything on the list'
          : x.goal
            ? 'Towards this goal'
            : 'Part of this gift';
  return (
    <div className="wrap page co">
      <Link className="link row back" to={x.back}>
        <ArrowLeft size={17} />
        Back to {x.goal ? 'the goal' : x.title}
      </Link>
      <div className="pay">
        <h1>
          {x.any
            ? `Let ${x.hosts} choose`
            : x.goal
              ? 'Help make it happen'
              : whole || (way.kind === 'rest' && !g.given)
                ? `Give ${x.hosts} ${it}`
                : `Give towards ${it}`}
        </h1>
        <aside>
          <div className="bill">
            <div className="bill-top">
              <Pic src={x.image} pos={x.pos} />
              <div>
                <strong>{x.name}</strong>
                <p className="muted small">For {x.hosts}</p>
              </div>
            </div>
            {!picking && (
              <div className="bill-sum">
                <span>{sum}</span>
                <strong className="num">{rwf(due)}</strong>
                {(x.any || x.goal || g.parts || g.left > 1) && (
                  <button type="button" className="link small" onClick={() => setPicking(true)}>
                    Change
                  </button>
                )}
              </div>
            )}
            {!whole && !x.any && (
              <div className="bill-bar">
                <Raised raised={Math.min(g.given + due, share)} total={share} />
                {due > 0 && <p className="muted small">With your {x.goal ? 'help' : 'gift'} included</p>}
              </div>
            )}
            <p className={`bill-foot ${x.goal || x.own || x.any ? 'is-key' : ''}`}>
              {x.any
                ? `${x.hosts} can put this towards anything on this list, and you’ll see what. It’s never paid to them as cash. Whatever isn’t used by ${fullDate(x.by)} comes back to you.`
                : x.goal
                  ? `We pay whoever has to be paid. ${x.hosts} can’t take it out as cash.`
                  : x.own
                    ? `We hold this until the price is covered. Then we ask ${x.hosts} which shop or seller to pay, and pay them directly. It’s never paid out as cash.`
                    : `${stop(`Sold by ${x.seller}`)} ${stop(x.deliveryNote)}`}
            </p>
          </div>
        </aside>
        <form ref={form} onSubmit={submit} noValidate>
          {again && !a.error && (
            <Note tone="warn" title="That payment didn’t go through">
              You weren’t charged. Everything you filled in is still here. Try again, or choose another way to
              pay below.
            </Note>
          )}
          {picking && (
            <fieldset>
              <legend>How much would you like to give?</legend>
              <HowMuch
                x={g}
                way={way}
                onWay={(w) => {
                  setWay(w);
                  a.clear();
                }}
                error={a.field('amount')}
              />
            </fieldset>
          )}
          <fieldset>
            <legend>Who’s it from?</legend>
            <Field label="Your name" hint="A couple, a family or a team is fine too." error={a.field('name')}>
              <Input
                value={f.name}
                onChange={(e) => up({ name: e.target.value })}
                autoComplete="name"
                maxLength={80}
              />
            </Field>
            <Field
              label={`A message for ${x.hosts}`}
              optional
              error={a.field('message')}
              hint={
                f.message
                  ? `${400 - f.message.length} characters left`
                  : x.privateGoal
                    ? 'Only people with this goal’s link will see it.'
                    : 'It will appear on their registry.'
              }
            >
              <Textarea
                value={f.message}
                rows={2}
                onChange={(e) => up({ message: e.target.value })}
                maxLength={400}
              />
            </Field>
            <Toggle
              checked={f.anonymous}
              onChange={(v) => up({ anonymous: v })}
              label="Give without showing my name"
              hint={
                f.anonymous
                  ? `Neither guests nor ${x.hosts} will see it. We keep it only in case you need help.`
                  : undefined
              }
            />
          </fieldset>
          <fieldset>
            <legend>How would you like to pay?</legend>
            <Choice
              name="Payment method"
              value={f.method}
              onValue={(v) => {
                up({ method: v });
                a.clear();
              }}
              options={PAY_METHODS.map((p) => ({
                id: p.id as string,
                label: p.label,
                hint: p.needsPhone ? undefined : 'Visa or Mastercard, from any country',
              }))}
            />
            {m.needsPhone ? (
              <Field
                label={`${m.label} number`}
                error={a.field('phone')}
                hint={`You’ll approve the payment on this phone. ${f.anonymous ? `${x.hosts} won’t see the number.` : `${x.hosts} can see the number, to thank you.`}`}
              >
                <Input
                  type="tel"
                  inputMode="tel"
                  autoComplete="tel"
                  placeholder={f.method === 'momo' ? '078 812 3456' : '073 812 3456'}
                  value={f.phone}
                  onChange={(e) => up({ phone: e.target.value })}
                />
              </Field>
            ) : (
              <Field
                label="Your WhatsApp number"
                optional
                error={a.field('reach')}
                hint={`So we can reach you if plans change. ${x.hosts} won’t see it.`}
              >
                <Input
                  type="tel"
                  inputMode="tel"
                  autoComplete="tel"
                  placeholder="+250 788 123 456"
                  value={f.reach}
                  onChange={(e) => up({ reach: e.target.value })}
                />
              </Field>
            )}
          </fieldset>
          {!x.any && (
            <fieldset className="consent">
              <legend>{x.goal ? 'If this goal can’t go ahead' : 'If this gift can’t be bought'}</legend>
              {!consent ? (
                <div className="consent-is">
                  <p>
                    <strong>
                      {f.preference === 'specific'
                        ? 'We’ll ask you first, or refund you'
                        : `${x.hosts} can choose something else here`}
                    </strong>
                    <small>
                      {f.preference === 'specific'
                        ? 'Your money never moves unless you say yes.'
                        : 'Never cash. We’ll tell you what it went to.'}
                    </small>
                  </p>
                  <button type="button" className="link" onClick={() => setConsent(true)}>
                    Change
                  </button>
                </div>
              ) : (
                <Choice
                  name="If plans change"
                  value={f.preference}
                  error={a.field('preference')}
                  onValue={(preference) => {
                    up({ preference });
                  }}
                  options={[
                    {
                      id: 'specific',
                      label: 'Ask me first, or refund me',
                      hint: 'Your money never moves unless you say yes.',
                    },
                    {
                      id: 'flexible',
                      label: `Let ${x.hosts} choose something else here`,
                      hint: 'Never cash. We’ll tell you what it went to.',
                    },
                  ]}
                />
              )}
              {x.by && way.kind === 'part' && (
                <p className="muted small">
                  If the price isn’t covered by {fullDate(x.by)}, you’re refunded either way.
                </p>
              )}
            </fieldset>
          )}
          <div className="total">
            {due > 0 ? (
              <dl>
                <div>
                  <dt>Your gift</dt>
                  <dd>{rwf(due)}</dd>
                </div>
                <div>
                  <dt>Our fee</dt>
                  <dd>0 RWF</dd>
                </div>
                <div className="sum">
                  <dt>You pay</dt>
                  <dd>{rwf(due)}</dd>
                </div>
              </dl>
            ) : (
              <p className="muted">Choose an amount above and you’ll see the total here. There’s no fee.</p>
            )}
            {other && <FormError error={a.error} />}
            <Button type="submit" busy={a.busy} className="btn-block">
              <Lock size={17} />
              {due ? `Pay ${rwf(due)}` : 'Pay'}
            </Button>
            <p className="muted small">
              {session?.testPayments ? (
                <>
                  <TestTag /> No money will leave your account. The next screen lets you choose what happens.
                </>
              ) : (
                <>
                  We’ll hold {x.goal || x.any ? 'this amount' : 'this gift'} for you for 15 minutes while you
                  pay.
                </>
              )}
            </p>
          </div>
        </form>
      </div>
    </div>
  );
}
/** Stands in for the MoMo prompt or card page. It only exists while the test provider is installed. */
export function Sandbox() {
  const { ref } = useParams(),
    l = useLoad<any>(`/sandbox/${ref}`),
    a = useAction(),
    nav = useNavigate(),
    p = l.data;
  const pick = (outcome: string) =>
    a.run(async () => {
      const x = await api<{ token: string }>(`/sandbox/${ref}`, { outcome });
      nav(`/receipt/${x.token}`, { replace: true });
    });
  return (
    <main className="sandbox">
      <div>
        {l.error ? (
          <Failed error={l.error} />
        ) : !p ? (
          <Skeleton n={2} kind="row" />
        ) : (
          <>
            <div className="row between">
              <TestTag />
              <span className="muted small">No real money</span>
            </div>
            <h1 style={{ fontSize: 32 }}>{PAY_METHODS.find((m) => m.id === p.method)?.label} test payment</h1>
            <p>
              In a live payment,{' '}
              {p.method === 'card'
                ? 'you’d enter your card on the payment provider’s page.'
                : `a request would appear on the phone ending ${p.payer.replace(/•/g, '')}, asking for your PIN.`}{' '}
              Here you choose the outcome.
            </p>
            <div className="row between" style={{ background: 'var(--blush)', padding: 16, borderRadius: 6 }}>
              <span>{p.item}</span>
              <strong className="num">{rwf(p.amount)}</strong>
            </div>
            {p.status === 'pending' ? (
              <>
                <Button kind="leaf" busy={a.busy} onClick={() => pick('approve')}>
                  <Check size={18} />
                  Approve payment
                </Button>
                <Button kind="secondary" disabled={a.busy} onClick={() => pick('decline')}>
                  <X size={18} />
                  Decline payment
                </Button>
                <Link className="link" to={`/receipt/${p.token}`} replace style={{ textAlign: 'center' }}>
                  Leave it unpaid
                </Link>
              </>
            ) : (
              <>
                <Note>This payment is already finished.</Note>
                <Link className={btn()} to={`/receipt/${p.token}`} replace>
                  See the receipt
                </Link>
              </>
            )}
            <FormError error={a.error} />
          </>
        )}
      </div>
    </main>
  );
}
const PATH = ['fully_funded', 'awaiting_retailer', 'placed', 'dispatched', 'delivered'] as const;
type Step = { t: string; d?: string; done: boolean };
const Track = ({ steps }: { steps: Step[] }) => (
  <ol className="track">
    {steps.map((s, k) => (
      <li key={k} className={s.done ? 'is-done' : ''}>
        <i>{s.done && <Check size={15} />}</i>
        <div>
          <strong>{s.t}</strong>
          <p>{s.d}</p>
        </div>
      </li>
    ))}
  </ol>
);
const placeNow = (w: any, any = false) =>
  w.status === 'refunded'
    ? 'Refunded to you'
    : w.status === 'refund_due'
      ? 'Being refunded to you'
      : w.kind === 'waiting'
        ? `${any ? 'Waiting for them to choose' : 'Waiting for something else to be chosen'}. You’ll be refunded on ${shortDate(w.useBy)} if nothing is`
        : w.kind === 'goal'
          ? w.status === 'spent'
            ? `Paid to ${w.payee}`
            : w.payoutStatus
              ? `Being paid to ${w.payee}`
              : w.pot
                ? 'Set aside. The gift hasn’t been bought yet'
                : 'Set aside for this goal'
          : w.status === 'spent'
            ? 'Bought and delivered'
            : ['awaiting_contributions', 'gift_selected'].includes(w.orderStatus)
              ? 'Set aside. The gift hasn’t been bought yet'
              : (ORDER_STATUS[w.orderStatus as OrderStatus]?.guest ?? '');
function Question({ x, token, reload }: { x: any; token: string; reload: () => Promise<void> }) {
  const a = useAction(),
    say = useToast(),
    q = x.question,
    send = (choice: string, msg: string) =>
      a.run(async () => {
        await api(`/receipts/${token}/answer`, { question: q.id, choice });
        say(msg);
        await reload();
        window.scrollTo(0, 0);
      });
  return (
    <section className="ask stack" aria-labelledby="ask">
      <h2 id="ask">{x.hosts} would like to ask you something</h2>
      <p>
        You gave {rwf(q.amount)} only for <strong>{q.fromName}</strong>. They’d like to use it for{' '}
        <strong>{q.toName}</strong> instead.
      </p>
      {q.reason && <blockquote>{q.reason}</blockquote>}
      <div className="row">
        <Button busy={a.busy} onClick={() => send('agree', 'Thank you. Your gift has moved.')}>
          Yes, move it
        </Button>
        <Button
          kind="secondary"
          disabled={a.busy}
          onClick={() => send('keep', 'Your gift stays where it is.')}
        >
          Keep it where it is
        </Button>
        <Button kind="quiet" disabled={a.busy} onClick={() => send('refund', 'Your refund is on its way.')}>
          Refund me instead
        </Button>
      </div>
      <FormError error={a.error} />
      <p className="muted small">
        It’s entirely up to you, and {x.hosts} can’t answer for you. If you don’t reply by{' '}
        {shortDate(q.closesAt)}, nothing moves.
      </p>
    </section>
  );
}
export function Receipt() {
  const { token = '' } = useParams(),
    l = useLoad<any>(`/receipts/${token}`),
    x = l.data,
    [help, setHelp] = useState(false),
    undo = useAction();
  useEffect(() => {
    if (x?.status !== 'pending') return;
    const h = setInterval(() => void l.reload(), 4000);
    return () => clearInterval(h);
  }, [x?.status, l.reload]);
  useEffect(() => {
    if (!x) return;
    keepReceipt(token);
    if (x.status === 'confirmed')
      try {
        sessionStorage.removeItem(DRAFT);
      } catch {
        /* fine */
      }
  }, [x?.status, token]);
  if (l.error) return <Failed error={l.error} retry={l.reload} />;
  if (!x)
    return (
      <div className="wrap narrow page">
        <Skeleton n={4} kind="row" />
      </div>
    );
  const ok = x.status === 'confirmed',
    any = !!x.any,
    own = !!x.custom,
    goal = !!x.goalId && !own,
    covered = x.raised + x.topped >= x.total,
    moved = x.elsewhere,
    short = ok && !any && !moved && x.group && !covered,
    refund = ['refund_due', 'refunded'].includes(x.status),
    at = (s: string) => [...x.events].reverse().find((e: any) => e.status === s),
    it = quoted(x.item),
    url = goal ? goalUrl(x.slug, x.goalId) : x.itemId ? giftUrl(x.slug, x.itemId) : registryUrl(x.slug);
  const retry = `/r/${x.slug}/give/${any ? 'any' : goal ? x.goalId : x.itemId}?again&${any || goal || own || x.amount < x.total ? `amount=${x.amount}` : `qty=${x.qty}`}`,
    placed = any && x.where.some((w: any) => w.kind !== 'waiting');
  const path = PATH,
    reached = path.findIndex((s) => s === x.orderStatus),
    used = x.where.some((w: any) => w.kind === 'goal' && w.status === 'spent');
  const nudge = goal
    ? `I’ve just given to ${x.hosts}: ${x.item}. There’s ${rwf(x.total - x.raised)} to go. Want to join in?`
    : `I’ve just given towards ${x.hosts}’s gift: ${x.item}. There’s ${rwf(x.total - x.raised)} to go. Want to join in?`;
  const steps: Step[] = any
    ? [
        { t: 'Your money arrived', d: shortDate(x.at), done: true },
        {
          t: `${x.hosts} choose what it’s for`,
          d: 'Anything on their list. You’ll see it here',
          done: placed,
        },
        { t: 'It helps buy it', d: 'We pay the shop, or whoever sells it. Never cash', done: false },
      ]
    : own
      ? [
          { t: 'Your money arrived', d: shortDate(x.at), done: true },
          {
            t: 'The price is covered',
            d: x.topped
              ? `${x.hosts} is paying the last ${rwf(x.topped)}`
              : covered
                ? undefined
                : `${rwf(x.total - x.raised)} to go`,
            done: covered || used,
          },
          {
            t: 'The seller is paid',
            d: x.payouts.length
              ? x.payouts.map((p: any) => `${p.payee} (${shortDate(p.at)})`).join('. ')
              : `We ask ${x.hosts} who sells it, check, and pay them directly`,
            done: used,
          },
          { t: `It’s ready for ${x.hosts} to collect`, d: 'They arrange this with the seller', done: false },
        ]
      : goal
        ? [
            { t: 'Your money arrived', d: shortDate(x.at), done: true },
            {
              t: 'The target is reached',
              d: x.raised >= x.total ? undefined : `${rwf(x.total - x.raised)} to go`,
              done: x.raised >= x.total || used,
            },
            {
              t: 'The money is used',
              d: x.payouts.length
                ? x.payouts
                    .map((p: any) => `${p.payee}, ${p.purpose.toLowerCase()} (${shortDate(p.at)})`)
                    .join('. ')
                : 'We pay whoever has to be paid, and show it here',
              done: used,
            },
          ]
        : [
            { t: 'Your money arrived', d: shortDate(x.at), done: true },
            ...path.map((s, k) => {
              const e = at(s),
                done = k < reached || (k === reached && s !== 'awaiting_retailer');
              return {
                t: ORDER_STATUS[s].guest,
                done,
                d:
                  s === 'fully_funded' && short
                    ? `${rwf(x.total - x.raised)} to go`
                    : s === 'fully_funded' && x.holdReason === 'address'
                      ? `Waiting for ${x.hosts} to add a delivery address`
                      : s === 'fully_funded' && x.holdReason === 'stock'
                        ? 'The shop is short of stock. We’re sorting it out'
                        : e && done
                          ? shortDate(e.at)
                          : s === 'delivered'
                            ? x.deliveryNote
                            : s === 'awaiting_retailer'
                              ? `By ${x.seller}`
                              : '',
              };
            }),
          ];
  const thanks = any
    ? `You’ve given ${x.hosts} ${rwf(x.amount)} to put towards anything on their list.`
    : short || goal
      ? `You’ve given ${rwf(x.amount)} towards ${it}${goal ? '' : ` for ${x.hosts}`}.`
      : x.amount < x.total
        ? `Your ${rwf(x.amount)} helped give ${x.hosts} ${it}. The price is covered.`
        : `You’ve given ${x.hosts} ${it}.`;
  return (
    <div className="wrap narrow page stack-l">
      {x.question && <Question x={x} token={token} reload={l.reload} />}
      <div className="done">
        <span className={`seal ${ok ? '' : x.status === 'pending' ? 'is-wait' : 'is-bad'}`}>
          {ok ? (
            <Mark size={50} />
          ) : x.status === 'pending' ? (
            <Clock size={40} />
          ) : refund ? (
            <Check size={40} />
          ) : (
            <X size={40} />
          )}
        </span>
        <h1 style={{ fontSize: 'clamp(36px,6vw,54px)' }}>
          {ok
            ? 'Murakoze! Thank you'
            : x.status === 'pending'
              ? 'Waiting for your payment'
              : x.status === 'refunded'
                ? 'You’ve been refunded'
                : x.status === 'refund_due'
                  ? 'Your refund is on its way'
                  : x.status === 'expired'
                    ? 'This payment wasn’t finished'
                    : 'The payment didn’t go through'}
        </h1>
        <p className="lead">
          {ok
            ? moved
              ? `You gave ${rwf(x.amount)} towards ${it}. Plans changed, and here’s where your money is now.`
              : thanks
            : x.status === 'pending'
              ? 'Approve the request to finish. This page updates by itself.'
              : refund
                ? `${x.refunds.at(-1)?.reason ?? 'The gift was cancelled'}.${x.status === 'refund_due' ? ' We’re sending your money back the way you paid.' : ''}`
                : `You haven’t been charged. ${any ? 'You can try again whenever you like.' : `The ${goal ? 'goal' : 'gift'} is still open, and we’ve kept what you filled in.`}`}
        </p>
        {x.status === 'pending' && x.payment.resume && (
          <Link className={btn()} to={x.payment.resume}>
            Continue to payment
          </Link>
        )}
        {x.status === 'pending' && (
          <Button
            kind="secondary"
            busy={undo.busy}
            onClick={() =>
              undo.run(async () => {
                await cancelPayment(token);
                await l.reload();
              })
            }
          >
            Cancel this payment
          </Button>
        )}
        <FormError error={undo.error} />
        {['failed', 'expired'].includes(x.status) && (
          <div className="row" style={{ justifyContent: 'center' }}>
            <Link className={btn()} to={retry}>
              Try again
            </Link>
            <Link className={btn('secondary')} to={`/r/${x.slug}`}>
              Back to the registry
            </Link>
          </div>
        )}
      </div>
      {(moved || placed || x.where.length > 1) && (
        <section>
          <h2 className="sub">Where your {rwf(x.amount)} is</h2>
          <ul className="where">
            {x.where.map((w: any, i: number) => (
              <li key={i}>
                <div>
                  <strong>{w.name}</strong>
                  <p>{placeNow(w, any)}</p>
                </div>
                <b className="num">{rwf(w.amount)}</b>
              </li>
            ))}
          </ul>
        </section>
      )}
      {short && (
        <div className="panel stack">
          <Raised raised={x.raised} total={x.total} tall />
          <p>The quickest way to get there is to tell one or two friends.</p>
          <a
            className={btn('leaf')}
            href={whatsapp(`${withCode(nudge, x.slug)}\n${url}`)}
            target="_blank"
            rel="noopener noreferrer"
          >
            <WhatsAppIcon />
            Ask friends to join in
          </a>
          {x.decideBy && (
            <p className="muted small">
              If the price isn’t covered by {fullDate(x.decideBy)}, you’ll be refunded.
            </p>
          )}
        </div>
      )}
      <div className="bill">
        <div className="bill-top">
          <Pic src={x.image} />
          <div>
            <strong>{x.item}</strong>
            <p className="muted small">
              <Link to={`/r/${x.slug}`}>{x.title}</Link>
            </p>
          </div>
        </div>
        <dl>
          <div>
            <dt>{refund ? 'Amount paid' : ok ? 'You paid' : 'Amount'}</dt>
            <dd>
              <strong>{rwf(x.amount)}</strong>
            </dd>
          </div>
          <div>
            <dt>Paid with</dt>
            <dd>
              {PAY_METHODS.find((m) => m.id === x.payment.method)?.label} {x.payment.payer}
            </dd>
          </div>
          <div>
            <dt>From</dt>
            <dd>
              {x.name}
              {x.anonymous && ' (name hidden)'}
            </dd>
          </div>
          <div>
            <dt>If plans change</dt>
            <dd>
              {any
                ? 'Anything unused comes back to you'
                : x.preference === 'flexible'
                  ? 'May go to something else on this registry'
                  : 'Ask me first'}
            </dd>
          </div>
          <div>
            <dt>{x.orderNumber ? 'Order' : 'Date'}</dt>
            <dd>{!x.orderNumber ? shortDate(x.at) : `${x.orderNumber}, ${shortDate(x.at)}`}</dd>
          </div>
          {x.refunds.map((r: any, i: number) => (
            <div key={i}>
              <dt>Refund{x.refunds.length > 1 || r.amount < x.amount ? ` of ${rwf(r.amount)}` : ''}</dt>
              <dd>{r.status === 'succeeded' ? `Sent ${shortDate(r.completed_at)}` : 'Being processed'}</dd>
            </div>
          ))}
        </dl>
      </div>
      {ok && !moved && (
        <section>
          <h2 className="sub">What happens next</h2>
          <Track steps={steps} />
        </section>
      )}
      {(x.history.length > 1 || x.notices.length > 0) && (
        <details className="story">
          <summary>Everything that’s happened to your money</summary>
          <ol>
            {x.history.map((h: any, i: number) => (
              <li key={i}>
                <span className="muted small">{shortDate(h.at)}</span>
                <p>{h.text}</p>
                <b className="num">{rwf(h.amount)}</b>
              </li>
            ))}
          </ol>
          {!!x.notices.length && (
            <>
              <h3>Messages we’ve sent you</h3>
              {x.notices.map((n: any, i: number) => (
                <p key={i} className="small" style={{ marginTop: 10 }}>
                  <strong>{n.title}</strong> <span className="muted">{shortDate(n.at)}</span>
                  <br />
                  {n.body}
                </p>
              ))}
            </>
          )}
        </details>
      )}
      <div className="stack-s">
        <div className="row">
          <strong>Keep this page to follow your gift</strong>
          <CopyText value={host.shareUrl(`/receipt/${token}`)} label="Copy receipt link" />
        </div>
        <p className="muted small">
          On this phone or computer, you’ll also find it under{' '}
          <Link className="link" to="/given">
            Gifts you’ve given
          </Link>
          . Anyone with this link can answer for you, so don’t post it.
        </p>
        {(ok || x.status === 'refund_due') &&
          (x.dispute ? (
            <p className="muted">
              {x.dispute.status === 'open'
                ? 'You’ve reported a problem. We’re looking into it.'
                : `Your report was resolved: ${x.dispute.resolution}`}
            </p>
          ) : (
            <p>
              <button className="link" onClick={() => setHelp(true)}>
                Something’s wrong
              </button>
            </p>
          ))}
      </div>
      {help && (
        <Problem
          path={`/receipts/${token}/problem`}
          topics={
            !x.orderNumber
              ? [
                  'I was charged the wrong amount',
                  'I paid by mistake',
                  own || any ? 'I’m worried about this gift' : 'I’m worried about this goal',
                  'Something else',
                ]
              : ['It hasn’t arrived', 'I was charged the wrong amount', 'I paid by mistake', 'Something else']
          }
          onClose={() => setHelp(false)}
          onDone={l.reload}
        />
      )}
    </div>
  );
}
export function GivenPage() {
  const { session } = useSession(),
    { all, error, reload } = useGiven(!!session?.user),
    list = all?.gifts,
    wait = list?.filter((g) => g.question).length ?? 0;
  return (
    <div className="wrap mid page">
      <h1>Gifts you’ve given</h1>
      <p className="lead" style={{ margin: '12px 0 28px' }}>
        {session?.user
          ? 'Everything you gave while signed in, or on this device.'
          : 'Everything you gave on this phone or computer.'}
      </p>
      {!!all?.pending.length && (
        <div className="stack" style={{ marginBottom: 30 }}>
          {all.pending.map((p) => (
            <Unpaid key={p.token} p={p} onChange={() => void reload()} />
          ))}
        </div>
      )}
      {!!all?.reserved.length && (
        <section style={{ marginBottom: 34 }}>
          <h2 className="sub">Gifts you’re getting yourself</h2>
          {all.reserved.map((g) => (
            <Link key={g.token} className="own-row given-row" to={`/reserved/${g.token}`}>
              <Pic src={g.image} pos={g.imagePos} />
              <div>
                <h3>{g.item}</h3>
                <p className="muted small">
                  {g.title}
                  {g.seller && `, from ${g.seller}`}
                </p>
              </div>
              <Status s={g.status === 'bought' ? 'confirmed' : 'pending'}>
                {g.status === 'bought' ? 'Bought' : 'To buy'}
              </Status>
            </Link>
          ))}
        </section>
      )}
      {error ? (
        <Failed error={error} retry={reload} />
      ) : !all || !list ? (
        <Skeleton n={3} kind="row" />
      ) : !list.length ? (
        all.pending.length + all.reserved.length > 0 ? null : (
          <Empty
            title="Nothing here yet"
            action={
              <Link className={btn()} to="/find">
                Find a registry
              </Link>
            }
          >
            When you give, your receipt is kept here. If you gave on another device, open the receipt link you
            saved.
          </Empty>
        )
      ) : (
        <>
          {wait > 0 && (
            <Note
              tone="warn"
              title={wait === 1 ? 'Someone has a question for you' : `${wait} people have a question for you`}
            >
              Nothing moves unless you agree.
            </Note>
          )}
          {list.map((g) => (
            <Link key={g.token} className="own-row given-row" to={`/receipt/${g.token}`}>
              <Pic src={g.image} />
              <div>
                <h3>{g.item}</h3>
                <p className="muted small">
                  {g.title}, {shortDate(g.at)}
                </p>
                {g.now.some((n) => n !== g.item) && g.status === 'confirmed' && (
                  <p className="small">Now with {g.now.filter((n) => n !== g.item).join(', ')}</p>
                )}
                {g.question ? (
                  <Status s="asking">Waiting for your answer</Status>
                ) : (
                  g.status !== 'confirmed' && <Status s={g.status} />
                )}
              </div>
              <strong className="num">{rwf(g.amount)}</strong>
            </Link>
          ))}
        </>
      )}
    </div>
  );
}
export function Problem({
  path,
  topics,
  onClose,
  onDone,
}: {
  path: string;
  topics: string[];
  onClose: () => void;
  onDone: () => void;
}) {
  const [topic, setT] = useState(topics[0]!),
    [details, setD] = useState(''),
    a = useAction(),
    say = useToast();
  return (
    <Sheet
      title="Tell us what’s wrong"
      onClose={onClose}
      foot={
        <Button
          busy={a.busy}
          onClick={() =>
            a.run(async () => {
              await api(path, { topic, details });
              say('Sent to our team');
              onClose();
              onDone();
            })
          }
        >
          Send
        </Button>
      }
    >
      <div className="stack">
        <Field label="What happened?">
          <Select value={topic} onChange={(e) => setT(e.target.value)}>
            {topics.map((t) => (
              <option key={t}>{t}</option>
            ))}
          </Select>
        </Field>
        <Field label="Details" error={a.field('details')}>
          <Textarea value={details} onChange={(e) => setD(e.target.value)} rows={4} />
        </Field>
        {a.error && !a.error.fields.details && <FormError error={a.error} />}
      </div>
    </Sheet>
  );
}
export function Reserved() {
  const { token } = useParams(),
    l = useLoad<any>(`/claims/${token}`),
    a = useAction(),
    say = useToast(),
    x = l.data;
  useEffect(() => {
    if (x) keepReservation(token!);
  }, [!!x, token]);
  if (l.error) return <Failed error={l.error} retry={l.reload} />;
  if (!x)
    return (
      <div className="wrap narrow page">
        <Skeleton n={3} kind="row" />
      </div>
    );
  const mark = (status: string, m: string) =>
    a.run(async () => {
      await api(`/claims/${token}`, { status });
      say(m);
      await l.reload();
    });
  return (
    <div className="wrap narrow page stack-l">
      <div className="done">
        <span className={`seal ${x.status === 'released' ? 'is-bad' : ''}`}>
          <Mark size={50} />
        </span>
        <h1>
          {x.status === 'bought'
            ? 'Murakoze! Thank you'
            : x.status === 'released'
              ? 'This reservation has ended'
              : 'It’s yours to give'}
        </h1>
        <p className="lead">
          {x.status === 'bought'
            ? `We’ve told ${x.hosts} it’s taken care of.`
            : x.status === 'released'
              ? 'Another guest can choose it now.'
              : `Nobody else will buy this for ${x.hosts}. Now it’s over to you${x.seller ? `: get it from ${stop(x.seller)}` : '.'}`}
        </p>
        {x.status === 'reserved' && x.url && (
          <a className={btn()} href={x.url} target="_blank" rel="noopener noreferrer nofollow">
            {x.source === 'external' ? `Buy on ${x.seller}` : 'Open the link'}
          </a>
        )}
      </div>
      <div className="bill">
        <div className="bill-top">
          <Pic src={x.image} pos={x.imagePos} />
          <div>
            <strong>
              {x.item}
              {x.qty > 1 && `, ${x.qty} of them`}
            </strong>
            <p className="muted small">
              {x.price
                ? `About ${rwf(x.price)}${x.qty > 1 ? ' each' : ''}. Check before you pay.`
                : 'Price not known. Ask before you go.'}
            </p>
          </div>
        </div>
        <dl className="is-tall">
          {x.seller && (
            <div>
              <dt>Where</dt>
              <dd>{x.seller}</dd>
            </div>
          )}
          {x.about && (
            <div>
              <dt>What it is</dt>
              <dd>{x.about}</dd>
            </div>
          )}
          {x.note && (
            <div>
              <dt>Get this right</dt>
              <dd>{x.note}</dd>
            </div>
          )}
          <div>
            <dt>Getting it to them</dt>
            <dd>{x.handover || `Bring it with you, or ask ${x.hosts} where to send it.`}</dd>
          </div>
        </dl>
        <div className="bill-foot">
          You pay the seller directly. Impano doesn’t handle this order, so we can’t track it or refund it.
        </div>
      </div>
      {x.status === 'reserved' && (
        <div className="stack">
          <p>When you’ve bought it, come back and tell us so {x.hosts} can thank you.</p>
          <div className="row">
            <Button kind="leaf" busy={a.busy} onClick={() => mark('bought', 'Marked as bought')}>
              <Check size={18} />
              I’ve bought it
            </Button>
            <Button kind="secondary" disabled={a.busy} onClick={() => mark('released', 'Released')}>
              I can’t get it after all
            </Button>
          </div>
          <FormError error={a.error} />
          <p className="row muted">
            You’ll also find this under Gifts you’ve given on this device.
            <CopyText value={host.shareUrl(`/reserved/${token}`)} label="Copy link to this page" />
          </p>
        </div>
      )}
      <p>
        <Link className="link" to={`/r/${x.slug}`}>
          Back to {x.title}
        </Link>
      </p>
    </div>
  );
}
