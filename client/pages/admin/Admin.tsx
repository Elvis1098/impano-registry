import {
  AlertTriangle,
  Banknote,
  ChevronRight,
  Flag,
  Gift,
  HandHeart,
  KeyRound,
  LayoutDashboard,
  List,
  MessageCircle,
  Percent,
  RotateCcw,
  ShoppingBag,
  Shuffle,
  Store,
  Truck,
  Users,
  Wallet,
} from 'lucide-react';
import { type ReactNode, useState } from 'react';
import { Link, Outlet, useSearchParams } from 'react-router';
import {
  CATEGORIES,
  DEFAULT_COMMISSION_BPS,
  PAY_METHODS,
  categoryLabel,
  commissionOn,
  goalKind,
  num,
  occasion,
  pct,
  rwf,
} from '../../../shared/domain';
import { api, host, useAction, useLoad } from '../../lib/api';
import { ago, fullDate, shortDate } from '../../lib/format';
import { whatsapp } from '../../lib/share';
import { Export } from '../../ui/Export';
import { Bars, type Col, Console, HBars, Table } from '../../ui/console';
import {
  Button,
  Confirm,
  CopyText,
  Failed,
  Field,
  FormError,
  Input,
  Note,
  Pic,
  Raised,
  Select,
  Sheet,
  Skeleton,
  Status,
  Textarea,
  Toggle,
  WhatsAppIcon,
  btn,
  useToast,
} from '../../ui/index';
export function AdminLayout() {
  const l = useLoad<any>('/admin/overview'),
    t = l.data?.attention,
    s = 19;
  return (
    <Console
      admin
      items={[
        { to: '/admin', label: 'Overview', icon: <LayoutDashboard size={s} /> },
        { to: '/admin/orders', label: 'Orders', icon: <Truck size={s} />, count: t?.stuck },
        { to: '/admin/goals', label: 'Goals', icon: <Flag size={s} /> },
        { to: '/admin/requests', label: 'Own requests', icon: <HandHeart size={s} /> },
        { to: '/admin/goal-payments', label: 'To pay', icon: <Banknote size={s} />, count: t?.goalPayments },
        { to: '/admin/moves', label: 'Moved money', icon: <Shuffle size={s} /> },
        { to: '/admin/messages', label: 'Messages', icon: <MessageCircle size={s} />, count: t?.messages },
        { to: '/admin/payments', label: 'Payments', icon: <Wallet size={s} /> },
        { to: '/admin/refunds', label: 'Refunds', icon: <RotateCcw size={s} />, count: t?.refunds },
        { to: '/admin/disputes', label: 'Problems', icon: <AlertTriangle size={s} />, count: t?.disputes },
        { to: '/admin/retailers', label: 'Shops', icon: <Store size={s} />, count: t?.applications },
        { to: '/admin/commissions', label: 'Commission', icon: <Percent size={s} /> },
        { to: '/admin/registries', label: 'Registries', icon: <Gift size={s} /> },
        { to: '/admin/products', label: 'Products', icon: <ShoppingBag size={s} /> },
        { to: '/admin/users', label: 'People', icon: <Users size={s} /> },
        {
          to: '/admin/recoveries',
          label: 'Can’t sign in',
          icon: <KeyRound size={s} />,
          count: t?.recoveries,
        },
        { to: '/admin/activity', label: 'Activity', icon: <List size={s} /> },
      ]}
    >
      <Outlet context={l.reload} />
    </Console>
  );
}
const delta = (a: number, b: number) =>
  b
    ? `${a >= b ? 'up' : 'down'} ${Math.abs(Math.round((a / b - 1) * 100))}% on the 30 days before`
    : 'in the last 30 days';
export function AdminOverview() {
  const l = useLoad<any>('/admin/overview'),
    d = l.data;
  if (l.error) return <Failed error={l.error} retry={l.reload} />;
  if (!d) return <Skeleton n={5} kind="row" />;
  const todo = [
      [
        d.attention.recoveries,
        d.attention.recoveries === 1 ? 'person can’t sign in' : 'people can’t sign in',
        '/admin/recoveries',
      ],
      [
        d.attention.disputes,
        d.attention.disputes === 1 ? 'reported problem to resolve' : 'reported problems to resolve',
        '/admin/disputes',
      ],
      [
        d.attention.refunds,
        d.attention.refunds === 1 ? 'refund to process' : 'refunds to process',
        '/admin/refunds',
      ],
      [
        d.attention.goalPayments,
        d.attention.goalPayments === 1 ? 'payment to arrange' : 'payments to arrange',
        '/admin/goal-payments',
      ],
      [
        d.attention.messages,
        d.attention.messages === 1 ? 'message to send to a giver' : 'messages to send to givers',
        '/admin/messages',
      ],
      [
        d.attention.stuck,
        d.attention.stuck === 1 ? 'funded order that can’t be placed' : 'funded orders that can’t be placed',
        '/admin/orders?s=stuck',
      ],
      [
        d.attention.late,
        d.attention.late === 1 ? 'order unconfirmed for 2 days' : 'orders unconfirmed for 2 days',
        '/admin/orders?s=awaiting_retailer',
      ],
      [
        d.attention.applications,
        d.attention.applications === 1 ? 'shop waiting for approval' : 'shops waiting for approval',
        '/admin/retailers',
      ],
    ].filter((x) => x[0]) as [number, string, string][],
    m = d.money,
    f = d.funnel,
    k = d.kinds,
    rate = (a: number, b: number) => (b ? `${((a / b) * 100).toFixed(1)}%` : '');
  return (
    <div className="stack-l">
      <h1>Overview</h1>
      <dl className="kpis">
        <div>
          <dt>Given, last 30 days</dt>
          <dd>
            {num(d.gifted)}
            <small>RWF, {delta(d.gifted, d.giftedPrev)}</small>
          </dd>
        </div>
        <div>
          <dt>Payments</dt>
          <dd>
            {d.payments}
            <small>average {rwf(d.payments ? d.gifted / d.payments : 0)}</small>
          </dd>
        </div>
        <div>
          <dt>New registries</dt>
          <dd>
            {d.registries}
            <small>{d.registriesPrev} in the 30 days before</small>
          </dd>
        </div>
        <div>
          <dt>Commission earned</dt>
          <dd>
            {num(d.commission)}
            <small>RWF on delivered orders</small>
          </dd>
        </div>
      </dl>
      <div className="duo">
        <section className="panel">
          <h2>Given by week</h2>
          <Bars
            title="Paid"
            fmt={rwf}
            data={d.weeks.map((w: any) => ({ label: shortDate(w.to), value: w.value }))}
          />
        </section>
        <section className="sec todo">
          <header>
            <h2>Needs attention</h2>
          </header>
          {todo.length ? (
            todo.map(([n, t, to]) => (
              <Link key={t} to={to}>
                <b>{n}</b>
                <span>{t}</span>
                <ChevronRight size={18} />
              </Link>
            ))
          ) : (
            <Note tone="good">Nothing is waiting for you.</Note>
          )}
        </section>
        <section className="panel stack">
          <h2>Gifts and goals</h2>
          <HBars
            fmt={rwf}
            data={[
              { label: 'Gifts', value: k.gifts.s, note: `${k.gifts.k} payments` },
              {
                label: 'Goals',
                value: k.goals.s,
                note: `${k.goals.k} payments, ${k.goalCount} goals, ${k.reached} reached`,
              },
            ]}
          />
          <p className="muted small">
            Shops pay commission on gifts. Goals earn nothing today, so growth in goals doesn’t show in
            commission. {k.withGoals} of {k.registries} registries have a goal.
          </p>
        </section>
        <section className="sec">
          <header>
            <h2>If plans change</h2>
          </header>
          <dl className="ledger">
            <div>
              <dt>Givers who chose flexible</dt>
              <dd>
                {k.flexible} of {k.flexible + k.specific}
                {k.flexible + k.specific > 0 &&
                  ` (${Math.round((k.flexible / (k.flexible + k.specific)) * 100)}%)`}
              </dd>
            </div>
            <div>
              <dt>Asked, and agreed</dt>
              <dd>
                {k.agreed} of {k.asked}
              </dd>
            </div>
            <div>
              <dt>Moved in total</dt>
              <dd>{rwf(k.moved)}</dd>
            </div>
            <div>
              <dt>From gifts to goals</dt>
              <dd>{rwf(k.giftToGoal)}</dd>
            </div>
            <div>
              <dt>From goals to gifts</dt>
              <dd>{rwf(k.goalToGift)}</dd>
            </div>
            <div>
              <dt>Commission effect at {pct(DEFAULT_COMMISSION_BPS)}</dt>
              <dd>
                {k.goalToGift >= k.giftToGoal ? '' : '−'}
                {rwf(Math.abs(commissionOn(k.goalToGift - k.giftToGoal, DEFAULT_COMMISSION_BPS)))}
              </dd>
            </div>
          </dl>
        </section>
        <section className="panel">
          <h2>Given by occasion</h2>
          <HBars
            fmt={rwf}
            data={d.byOccasion.map((o: any) => ({
              label: occasion(o.occasion).label,
              value: o.value,
              note: o.n === 1 ? '1 registry' : `${o.n} registries`,
            }))}
          />
        </section>
        <section className="sec">
          <header>
            <h2>Money held</h2>
            <Status s={m.balanced ? 'active' : 'failed'}>
              {m.balanced ? 'Books balance' : 'Books don’t balance'}
            </Status>
          </header>
          <dl className="ledger">
            <div>
              <dt>Collected from guests</dt>
              <dd>{rwf(m.collected)}</dd>
            </div>
            <div>
              <dt>Refunded</dt>
              <dd>
                {m.refunded ? '−' : ''}
                {rwf(m.refunded)}
              </dd>
            </div>
            <div>
              <dt>Paid to shops</dt>
              <dd>
                {m.paidOut ? '−' : ''}
                {rwf(m.paidOut)}
              </dd>
            </div>
            <div>
              <dt>Paid out for goals</dt>
              <dd>
                {m.paidForGoals ? '−' : ''}
                {rwf(m.paidForGoals)}
              </dd>
            </div>
            <div className="tot">
              <dt>Should be with the provider</dt>
              <dd>{rwf(m.expected)}</dd>
            </div>
            <div>
              <dt>For gifts not yet delivered</dt>
              <dd>{rwf(m.giftFunds)}</dd>
            </div>
            <div>
              <dt>For goals not yet paid</dt>
              <dd>{rwf(m.goalFunds)}</dd>
            </div>
            <div>
              <dt>Waiting for a new home</dt>
              <dd>{rwf(m.waitingFunds)}</dd>
            </div>
            <div>
              <dt>Refunds still to send</dt>
              <dd>{rwf(m.refundsDue)}</dd>
            </div>
            <div>
              <dt>Owed to shops</dt>
              <dd>{rwf(m.retailersOwed)}</dd>
            </div>
            <div>
              <dt>Commission</dt>
              <dd>{rwf(m.commission)}</dd>
            </div>
          </dl>
        </section>
        <section className="panel">
          <h2>From visit to gift</h2>
          <HBars
            fmt={num}
            data={[
              { label: 'Registry visits', value: f.views },
              { label: 'Started paying', value: f.started, note: rate(f.started, f.views) },
              { label: 'Paid', value: f.paid, note: f.started ? `${rate(f.paid, f.started)} of those` : '' },
            ]}
          />
        </section>
      </div>
    </div>
  );
}
type Tools = { act: (fn: () => Promise<unknown>, msg: string) => Promise<boolean>; busy: boolean };
interface View {
  title: string;
  what: string;
  empty: string;
  search: (x: any) => string;
  filter?: { label: string; options: [string, string][]; test: (x: any, v: string) => boolean };
  cols: (t: Tools & { open: (x: any) => void }) => Col<any>[];
  detail?: (x: any, t: Tools, close: () => void) => ReactNode;
}
const opts = (...o: [string, string][]) => o,
  byStatus = (options: [string, string][]) => ({
    label: 'Any status',
    options,
    test: (x: any, v: string) => x.status === v,
  });
const VIEWS: Record<string, View> = {
  orders: {
    title: 'Orders',
    what: 'orders',
    empty: 'No orders match.',
    search: (x) => `${x.number} ${x.item} ${x.shop} ${x.registry}`,
    filter: {
      label: 'Any status',
      options: opts(
        ['stuck', 'Funded but stuck'],
        ['awaiting_contributions', 'Still collecting'],
        ['awaiting_retailer', 'Waiting for the shop'],
        ['placed', 'Shop is preparing it'],
        ['dispatched', 'On its way'],
        ['delivered', 'Delivered'],
        ['cancelled', 'Cancelled'],
        ['refunded', 'Refunded'],
      ),
      test: (x, v) => (v === 'stuck' ? x.status === 'fully_funded' : x.status === v),
    },
    cols: ({ open }) => [
      {
        h: 'Order',
        lead: true,
        csv: (x) => x.number,
        v: (x) => (
          <>
            {x.item}
            <small>{x.number}</small>
          </>
        ),
      },
      { h: 'Registry', csv: (x) => x.registry, v: (x) => <Link to={`/r/${x.slug}`}>{x.registry}</Link> },
      { h: 'Shop', csv: (x) => x.shop, v: (x) => x.shop },
      {
        h: 'Status',
        csv: (x) => x.status,
        v: (x) => (
          <>
            <Status s={x.status} />
            {x.hold && <small>{x.hold === 'stock' ? 'Shop is out of stock' : 'No delivery address'}</small>}
          </>
        ),
      },
      {
        h: 'Paid',
        r: true,
        csv: (x) => x.raised,
        v: (x) => (
          <>
            {rwf(x.raised)}
            {x.raised < x.total && <small>of {rwf(x.total)}</small>}
          </>
        ),
      },
      { h: 'Updated', r: true, csv: (x) => x.at, v: (x) => ago(x.at) },
      {
        h: '',
        act: true,
        r: true,
        v: (x) => (
          <Button kind="secondary" className="btn-s" onClick={() => open(x)}>
            Open
          </Button>
        ),
      },
    ],
    detail: (x, t, close) => <OrderPanel x={x} t={t} close={close} />,
  },
  goals: {
    title: 'Goals',
    what: 'goals',
    empty: 'No goals match.',
    search: (x) => `${x.title} ${x.registry} ${x.owner}`,
    filter: byStatus(opts(['active', 'Collecting'], ['closed', 'Stopped'], ['removed', 'Removed'])),
    cols: () => [
      {
        h: 'Goal',
        lead: true,
        csv: (x) => x.title,
        v: (x) => (
          <>
            {x.status === 'removed' ? x.title : <Link to={`/r/${x.slug}/goal/${x.id}`}>{x.title}</Link>}
            <small>
              {goalKind(x.kind).label}
              {x.visibility === 'private' && ', by link only'}
            </small>
          </>
        ),
      },
      {
        h: 'Registry',
        csv: (x) => x.registry,
        v: (x) => (
          <>
            {x.registry}
            <small>{x.owner}</small>
          </>
        ),
      },
      {
        h: 'Given',
        r: true,
        csv: (x) => x.raised,
        v: (x) => (
          <>
            {rwf(x.raised)}
            <small>of {rwf(x.target)}</small>
          </>
        ),
      },
      { h: 'Used', r: true, csv: (x) => x.spent, v: (x) => rwf(x.spent) },
      {
        h: 'Needed by',
        csv: (x) => x.deadline ?? '',
        v: (x) => (x.deadline ? shortDate(x.deadline) : 'No date'),
      },
      {
        h: 'Status',
        csv: (x) => x.status,
        v: (x) => (
          <Status s={x.status === 'removed' ? 'cancelled' : x.raised >= x.target ? 'reached' : x.status}>
            {x.status === 'removed'
              ? 'Removed'
              : x.raised >= x.target
                ? undefined
                : x.status === 'active'
                  ? 'Collecting'
                  : 'Stopped'}
          </Status>
        ),
      },
    ],
  },
  requests: {
    title: 'Gifts owners added themselves',
    what: 'requests',
    empty: 'Nothing matches.',
    search: (x) => `${x.name} ${x.about} ${x.seller} ${x.url ?? ''} ${x.registry} ${x.owner}`,
    filter: {
      label: 'Added any way',
      options: opts(['custom', 'Own requests'], ['external', 'Other websites']),
      test: (x, v) => x.source === v,
    },
    cols: () => [
      {
        h: 'Gift',
        lead: true,
        csv: (x) => x.name,
        v: (x) => (
          <span className="with-pic">
            <Pic src={x.image} />
            <span>
              <Link to={`/r/${x.slug}/g/${x.id}`}>{x.name}</Link>
              <small>{x.about || x.note}</small>
            </span>
          </span>
        ),
      },
      {
        h: 'Added as',
        csv: (x) => x.source,
        v: (x) => (x.source === 'custom' ? 'Own request' : 'Other website'),
      },
      {
        h: 'Where',
        csv: (x) => x.seller,
        v: (x) => (
          <>
            {x.seller || 'Not said'}
            {x.url && (
              <small>
                <a href={x.url} target="_blank" rel="noopener noreferrer nofollow">
                  Open link
                </a>
              </small>
            )}
          </>
        ),
      },
      {
        h: 'Registry',
        csv: (x) => x.registry,
        v: (x) => (
          <>
            {x.registry}
            <small>{x.owner}</small>
          </>
        ),
      },
      { h: 'Price', r: true, csv: (x) => x.price, v: (x) => (x.price ? rwf(x.price) : 'Not known') },
      {
        h: 'Given',
        r: true,
        csv: (x) => x.raised,
        v: (x) => (x.claim ? (x.claim === 'bought' ? 'Bought by a guest' : 'Reserved') : rwf(x.raised)),
      },
      { h: 'Added', r: true, csv: (x) => x.at, v: (x) => ago(x.at) },
    ],
  },
  'goal-payments': {
    title: 'Payments to arrange',
    what: 'goalPayments',
    empty: 'Nobody has asked for a payment yet.',
    search: (x) => `${x.payee} ${x.goal} ${x.registry} ${x.owner} ${x.reference}`,
    filter: byStatus(
      opts(['requested', 'To check'], ['approved', 'To pay'], ['paid', 'Paid'], ['declined', 'Declined']),
    ),
    cols: ({ open }) => [
      {
        h: 'Pay',
        lead: true,
        csv: (x) => x.payee,
        v: (x) => (
          <>
            {x.payee}
            <small>{x.purpose}</small>
          </>
        ),
      },
      {
        h: 'Gift or goal',
        csv: (x) => x.goal,
        v: (x) => (
          <>
            {x.goal}
            <small>
              {x.kind === 'gift' ? 'Gift, ' : 'Goal, '}
              {x.registry}, {x.owner}
            </small>
          </>
        ),
      },
      { h: 'Amount', r: true, csv: (x) => x.amount, v: (x) => rwf(x.amount) },
      {
        h: 'Status',
        csv: (x) => x.status,
        v: (x) => (
          <>
            <Status s={x.status}>
              {x.status === 'requested' ? 'To check' : x.status === 'approved' ? 'To pay' : undefined}
            </Status>
            {x.reference && <small>{x.reference}</small>}
          </>
        ),
      },
      { h: 'Asked', r: true, csv: (x) => x.at, v: (x) => ago(x.at) },
      {
        h: '',
        act: true,
        r: true,
        v: (x) => (
          <Button
            kind={['requested', 'approved'].includes(x.status) ? 'primary' : 'secondary'}
            className="btn-s"
            onClick={() => open(x)}
          >
            Open
          </Button>
        ),
      },
    ],
    detail: (x, t, close) => <GoalPaymentPanel x={x} t={t} close={close} />,
  },
  moves: {
    title: 'Moved money',
    what: 'moves',
    empty: 'No money has been moved.',
    search: (x) => `${x.source} ${x.target} ${x.registry}`,
    filter: byStatus(
      opts(['asking', 'Waiting for answers'], ['done', 'Finished'], ['withdrawn', 'Withdrawn']),
    ),
    cols: () => [
      {
        h: 'Move',
        lead: true,
        csv: (x) => `${x.source || 'Waiting money'} to ${x.target}`,
        v: (x) => (
          <span className="wide-cell">
            {x.source || 'Waiting money'} to {x.target}
            <small>{x.reason && `“${x.reason}”`}</small>
          </span>
        ),
      },
      { h: 'Registry', csv: (x) => x.registry, v: (x) => <Link to={`/r/${x.slug}`}>{x.registry}</Link> },
      { h: 'Moved', r: true, csv: (x) => x.moved, v: (x) => rwf(x.moved) },
      { h: 'Allowed already', r: true, csv: (x) => x.allowed, v: (x) => x.allowed },
      { h: 'Agreed', r: true, csv: (x) => x.agreed, v: (x) => x.agreed },
      { h: 'Said no', r: true, csv: (x) => x.refused, v: (x) => x.refused },
      { h: 'Waiting', r: true, csv: (x) => x.waiting, v: (x) => x.waiting },
      { h: 'Status', csv: (x) => x.status, v: (x) => <Status s={x.status} /> },
      { h: 'When', r: true, csv: (x) => x.at, v: (x) => ago(x.at) },
    ],
  },
  messages: {
    title: 'Messages to givers',
    what: 'messages',
    empty: 'No messages.',
    search: (x) => `${x.name} ${x.phone} ${x.body}`,
    filter: byStatus(opts(['waiting', 'To send'], ['sent', 'Sent'])),
    cols: ({ act, busy }) => [
      {
        h: 'To',
        lead: true,
        csv: (x) => x.name,
        v: (x) => (
          <>
            {x.name}
            <small>{x.phone}</small>
          </>
        ),
      },
      { h: 'Message', csv: (x) => x.body, v: (x) => x.body },
      {
        h: 'Status',
        csv: (x) => x.status,
        v: (x) => (
          <Status s={x.status}>{x.status === 'waiting' ? 'To send' : `Sent ${shortDate(x.sent)}`}</Status>
        ),
      },
      {
        h: '',
        act: true,
        r: true,
        v: (x) =>
          x.status === 'waiting' && (
            <span className="row" style={{ justifyContent: 'flex-end', gap: 8, flexWrap: 'nowrap' }}>
              <a
                className={btn('leaf', 'btn-s')}
                target="_blank"
                rel="noopener noreferrer"
                href={whatsapp(`${x.body}\n${host.shareUrl(`/receipt/${x.token}`)}`, x.phone)}
              >
                <WhatsAppIcon size={17} />
                Open
              </a>
              <Button
                kind="secondary"
                className="btn-s"
                disabled={busy}
                onClick={() => void act(() => api(`/admin/messages/${x.id}/sent`, {}), 'Marked as sent')}
              >
                Mark sent
              </Button>
            </span>
          ),
      },
    ],
  },
  payments: {
    title: 'Payments and contributions',
    what: 'payments',
    empty: 'No payments match.',
    search: (x) => `${x.name} ${x.number} ${x.item} ${x.ref}`,
    filter: byStatus(
      opts(['succeeded', 'Paid'], ['pending', 'Pending'], ['failed', 'Failed'], ['expired', 'Expired']),
    ),
    detail: (x) => <TracePanel x={x} />,
    cols: ({ open }) => [
      {
        h: 'From',
        lead: true,
        csv: (x) => x.name,
        v: (x) => (
          <>
            {x.name}
            {!!x.anonymous && <small>Anonymous to the owner and guests</small>}
          </>
        ),
      },
      {
        h: 'Towards',
        csv: (x) => x.item,
        v: (x) => (
          <>
            {x.item}
            <small>{x.goal ? 'Goal' : x.number}</small>
          </>
        ),
      },
      {
        h: 'If plans change',
        csv: (x) => x.preference,
        v: (x) => (x.preference === 'flexible' ? 'Flexible' : 'Ask first'),
      },
      { h: 'Method', csv: (x) => x.method, v: (x) => PAY_METHODS.find((m) => m.id === x.method)?.label },
      { h: 'Amount', r: true, csv: (x) => x.amount, v: (x) => rwf(x.amount) },
      {
        h: 'Payment',
        csv: (x) => x.status,
        v: (x) => (
          <>
            <Status s={x.status} />
            {x.failure && <small>{x.failure}</small>}
          </>
        ),
      },
      { h: 'Contribution', csv: (x) => x.gift, v: (x) => <Status s={x.gift} /> },
      { h: 'Reference', csv: (x) => x.ref, v: (x) => <small>{x.ref}</small> },
      { h: 'When', r: true, csv: (x) => x.at, v: (x) => ago(x.at) },
      {
        h: '',
        act: true,
        r: true,
        v: (x) =>
          x.status === 'succeeded' && (
            <Button kind="secondary" className="btn-s" onClick={() => open(x)}>
              Follow
            </Button>
          ),
      },
    ],
  },
  refunds: {
    title: 'Refunds',
    what: 'refunds',
    empty: 'No refunds match.',
    search: (x) => `${x.name} ${x.number} ${x.item}`,
    filter: byStatus(
      opts(
        ['requested', 'To process'],
        ['processing', 'With the provider'],
        ['failed', 'Failed'],
        ['succeeded', 'Sent'],
      ),
    ),
    cols: ({ act, busy }) => [
      {
        h: 'To',
        lead: true,
        csv: (x) => x.name,
        v: (x) => (
          <>
            {x.name}
            <small>{x.contact}</small>
          </>
        ),
      },
      {
        h: 'For',
        csv: (x) => x.item,
        v: (x) => (
          <>
            {x.item}
            <small>{x.number ?? 'Goal'}</small>
          </>
        ),
      },
      { h: 'Reason', csv: (x) => x.reason, v: (x) => x.reason },
      { h: 'Amount', r: true, csv: (x) => x.amount, v: (x) => rwf(x.amount) },
      {
        h: 'Status',
        csv: (x) => x.status,
        v: (x) => (
          <Status s={x.status}>{x.status === 'succeeded' ? `Sent ${shortDate(x.done)}` : undefined}</Status>
        ),
      },
      {
        h: '',
        act: true,
        r: true,
        v: (x) =>
          x.status === 'processing' ? (
            <span className="row" style={{ justifyContent: 'flex-end', gap: 8 }}>
              <Button
                className="btn-s"
                disabled={busy}
                onClick={() =>
                  void act(() => api(`/admin/refunds/${x.id}/finish`, { sent: true }), 'Marked as sent')
                }
              >
                It arrived
              </Button>
              <Button
                kind="secondary"
                className="btn-s"
                disabled={busy}
                onClick={() =>
                  void act(() => api(`/admin/refunds/${x.id}/finish`, { sent: false }), 'Marked as failed')
                }
              >
                It failed
              </Button>
            </span>
          ) : (
            ['requested', 'failed'].includes(x.status) && (
              <Button
                className="btn-s"
                disabled={busy}
                onClick={() => void act(() => api(`/admin/refunds/${x.id}`, {}), 'Refund sent')}
              >
                Send refund
              </Button>
            )
          ),
      },
    ],
  },
  disputes: {
    title: 'Problems',
    what: 'disputes',
    empty: 'Nobody has reported a problem.',
    search: (x) => `${x.number} ${x.topic} ${x.item} ${x.openedBy}`,
    filter: byStatus(opts(['open', 'Open'], ['resolved', 'Resolved'])),
    cols: ({ open }) => [
      {
        h: 'Problem',
        lead: true,
        csv: (x) => x.topic,
        v: (x) => (
          <>
            {x.topic}
            <small>{x.openedBy}</small>
          </>
        ),
      },
      {
        h: 'Order',
        csv: (x) => x.number,
        v: (x) => (
          <>
            {x.item}
            <small>{x.number ? `${x.number}, ${x.shop}` : 'Goal'}</small>
          </>
        ),
      },
      {
        h: 'Order status',
        csv: (x) => x.orderStatus ?? '',
        v: (x) => x.orderStatus && <Status s={x.orderStatus} />,
      },
      { h: 'Status', csv: (x) => x.status, v: (x) => <Status s={x.status} /> },
      { h: 'Reported', r: true, csv: (x) => x.at, v: (x) => ago(x.at) },
      {
        h: '',
        act: true,
        r: true,
        v: (x) => (
          <Button kind="secondary" className="btn-s" onClick={() => open(x)}>
            Open
          </Button>
        ),
      },
    ],
    detail: (x, t, close) => <DisputePanel x={x} t={t} close={close} />,
  },
  registries: {
    title: 'Registries',
    what: 'registries',
    empty: 'No registries match.',
    search: (x) => `${x.title} ${x.owner} ${x.slug}`,
    filter: {
      label: 'Any privacy',
      options: opts(['public', 'Public'], ['unlisted', 'Link only'], ['private', 'Private']),
      test: (x, v) => x.privacy === v,
    },
    cols: ({ act, busy }) => [
      {
        h: 'Registry',
        lead: true,
        csv: (x) => x.title,
        v: (x) => (
          <>
            {x.title}
            <small>
              {occasion(x.occasion).label}
              {x.date && `, ${fullDate(x.date)}`}
            </small>
          </>
        ),
      },
      { h: 'Owner', csv: (x) => x.owner, v: (x) => x.owner },
      {
        h: 'Privacy',
        csv: (x) => x.privacy,
        v: (x) => ({ public: 'Public', unlisted: 'Link only', private: 'Private' })[x.privacy as string],
      },
      { h: 'Gifts', r: true, csv: (x) => x.items, v: (x) => x.items },
      { h: 'Goals', r: true, csv: (x) => x.goals, v: (x) => x.goals },
      { h: 'Given', r: true, csv: (x) => x.raised, v: (x) => rwf(x.raised) },
      { h: 'Visits', r: true, csv: (x) => x.views, v: (x) => x.views },
      { h: 'Status', csv: (x) => x.status, v: (x) => <Status s={x.status} /> },
      {
        h: '',
        act: true,
        r: true,
        v: (x) => (
          <Button
            kind="secondary"
            className="btn-s"
            disabled={busy}
            onClick={() =>
              void act(
                () =>
                  api(`/admin/registries/${x.id}/status`, {
                    status: x.status === 'blocked' ? 'active' : 'blocked',
                  }),
                x.status === 'blocked' ? 'Registry unblocked' : 'Registry blocked',
              )
            }
          >
            {x.status === 'blocked' ? 'Unblock' : 'Block'}
          </Button>
        ),
      },
    ],
  },
  products: {
    title: 'Products',
    what: 'products',
    empty: 'No products match.',
    search: (x) => `${x.name} ${x.shop}`,
    filter: {
      label: 'Any category',
      options: CATEGORIES.map((c) => [c.id, c.label]),
      test: (x, v) => x.category === v,
    },
    cols: ({ act, busy }) => [
      {
        h: 'Product',
        lead: true,
        csv: (x) => x.name,
        v: (x) => (
          <div className="cell">
            <div style={{ width: 44, flex: 'none' }}>
              <Pic src={x.image} />
            </div>
            <div>
              {x.name}
              <small>{categoryLabel(x.category)}</small>
            </div>
          </div>
        ),
      },
      { h: 'Shop', csv: (x) => x.shop, v: (x) => x.shop },
      { h: 'Price', r: true, csv: (x) => x.price, v: (x) => rwf(x.price) },
      { h: 'Stock', r: true, csv: (x) => x.stock, v: (x) => x.stock },
      { h: 'On registries', r: true, csv: (x) => x.wanted, v: (x) => x.wanted },
      {
        h: 'Status',
        csv: (x) => x.status,
        v: (x) => <Status s={x.status}>{x.status === 'active' ? 'On sale' : 'Hidden'}</Status>,
      },
      {
        h: '',
        act: true,
        r: true,
        v: (x) => (
          <Button
            kind="secondary"
            className="btn-s"
            disabled={busy}
            onClick={() =>
              void act(
                () =>
                  api(`/admin/products/${x.id}/status`, {
                    status: x.status === 'active' ? 'hidden' : 'active',
                  }),
                x.status === 'active' ? 'Product hidden' : 'Product back on sale',
              )
            }
          >
            {x.status === 'active' ? 'Hide' : 'Show'}
          </Button>
        ),
      },
    ],
  },
  users: {
    title: 'People',
    what: 'users',
    empty: 'Nobody matches.',
    search: (x) => `${x.name} ${x.email} ${x.phone} ${x.shop}`,
    filter: {
      label: 'Everyone',
      options: opts(['customer', 'Registry owners'], ['retailer', 'Shops'], ['admin', 'Administrators']),
      test: (x, v) => x.role === v,
    },
    cols: ({ act, busy }) => [
      {
        h: 'Name',
        lead: true,
        csv: (x) => x.name,
        v: (x) => (
          <>
            {x.name}
            <small>{x.email ?? x.phone}</small>
          </>
        ),
      },
      {
        h: 'Role',
        csv: (x) => x.role,
        v: (x) =>
          x.role === 'customer'
            ? 'Registry owner'
            : x.role === 'retailer'
              ? `Shop: ${x.shop}`
              : 'Administrator',
      },
      { h: 'Registries', r: true, csv: (x) => x.registries, v: (x) => x.registries },
      { h: 'Joined', csv: (x) => x.at, v: (x) => fullDate(x.at) },
      { h: 'Status', csv: (x) => x.status, v: (x) => <Status s={x.status} /> },
      {
        h: '',
        act: true,
        r: true,
        v: (x) =>
          x.role !== 'admin' && (
            <Button
              kind="secondary"
              className="btn-s"
              disabled={busy}
              onClick={() =>
                void act(
                  () =>
                    api(`/admin/users/${x.id}/status`, {
                      status: x.status === 'active' ? 'suspended' : 'active',
                    }),
                  x.status === 'active' ? 'Account suspended' : 'Account restored',
                )
              }
            >
              {x.status === 'active' ? 'Suspend' : 'Restore'}
            </Button>
          ),
      },
    ],
  },
  recoveries: {
    title: 'People who can’t sign in',
    what: 'recoveries',
    empty: 'Nobody has asked for help signing in.',
    search: (x) => `${x.name} ${x.email} ${x.phone}`,
    cols: ({ open }) => [
      {
        h: 'Name',
        lead: true,
        csv: (x) => x.name,
        v: (x) => (
          <>
            {x.name}
            <small>
              {x.role === 'retailer'
                ? 'Shop'
                : `Registry owner, ${x.registries} ${x.registries === 1 ? 'registry' : 'registries'}`}
            </small>
          </>
        ),
      },
      {
        h: 'Contact on the account',
        csv: (x) => x.phone ?? x.email,
        v: (x) => (
          <>
            {x.phone ?? x.email}
            {x.phone && x.email && <small>{x.email}</small>}
          </>
        ),
      },
      {
        h: 'Status',
        csv: (x) => (x.used ? 'done' : x.expires ? 'sent' : 'new'),
        v: (x) => (
          <Status s={x.used ? 'resolved' : x.expires ? 'pending' : 'open'}>
            {x.used ? 'New password set' : x.expires ? 'Link made' : 'To send'}
          </Status>
        ),
      },
      { h: 'Asked', r: true, csv: (x) => x.at, v: (x) => ago(x.at) },
      {
        h: '',
        act: true,
        r: true,
        v: (x) =>
          !x.used && (
            <Button className="btn-s" onClick={() => open(x)}>
              Open
            </Button>
          ),
      },
    ],
    detail: (x, t) => <RecoveryPanel x={x} t={t} />,
  },
  activity: {
    title: 'Activity',
    what: 'activity',
    empty: 'Actions taken by administrators are recorded here.',
    search: (x) => `${x.action} ${x.target} ${x.name}`,
    cols: () => [
      { h: 'Action', lead: true, csv: (x) => x.action, v: (x) => x.action },
      { h: 'Details', csv: (x) => x.target, v: (x) => x.target },
      { h: 'By', csv: (x) => x.name, v: (x) => x.name },
      { h: 'When', r: true, csv: (x) => x.at, v: (x) => ago(x.at) },
    ],
  },
};
export function AdminList({ view }: { view: keyof typeof VIEWS & string }) {
  const [sp] = useSearchParams(),
    V = VIEWS[view]!,
    l = useLoad<any[]>(`/admin/list/${V.what}`),
    [q, setQ] = useState(''),
    [f, setF] = useState(() => sp.get('s') ?? ''),
    [open, setOpen] = useState<any>(null),
    a = useAction(),
    say = useToast();
  const t: Tools = {
      busy: a.busy,
      act: async (fn, msg) =>
        (await a.run(async () => {
          await fn();
          await l.reload();
          say(msg);
          return true;
        })) ?? false,
    },
    cols = V.cols({
      ...t,
      open: (x) => {
        a.clear();
        setOpen(x);
      },
    }),
    rows = (l.data ?? []).filter(
      (x) => V.search(x).toLowerCase().includes(q.toLowerCase()) && (!f || !V.filter || V.filter.test(x, f)),
    );
  return (
    <>
      <h1>{V.title}</h1>
      <div className="bar-tools">
        <Input
          className="search"
          type="search"
          aria-label={`Search ${V.title}`}
          placeholder="Search"
          value={q}
          onChange={(e) => setQ(e.target.value)}
        />
        {V.filter && (
          <Select aria-label="Filter" value={f} onChange={(e) => setF(e.target.value)}>
            <option value="">{V.filter.label}</option>
            {V.filter.options.map(([v, n]) => (
              <option key={v} value={v}>
                {n}
              </option>
            ))}
          </Select>
        )}
        <Export cols={cols} rows={rows} name={view} />
      </div>
      {!open && a.error && (
        <div style={{ marginBottom: 14 }}>
          <FormError error={a.error} />
        </div>
      )}
      {l.error ? (
        <Failed error={l.error} retry={l.reload} />
      ) : !l.data ? (
        <Skeleton n={6} kind="row" />
      ) : (
        <Table cols={cols} rows={rows} empty={V.empty} />
      )}
      {open && V.detail && (
        <Sheet title={open.number ?? V.title} onClose={() => setOpen(null)}>
          <div className="stack">
            {V.detail(open, t, () => setOpen(null))}
            <FormError error={a.error} />
          </div>
        </Sheet>
      )}
    </>
  );
}
function OrderPanel({ x, t, close }: { x: any; t: Tools; close: () => void }) {
  const [reason, set] = useState('');
  const live = !['cancelled', 'refunded', 'gift_selected'].includes(x.status);
  return (
    <>
      <p>
        <strong>{x.item}</strong> from {x.shop}, for <Link to={`/r/${x.slug}`}>{x.registry}</Link>
      </p>
      <p>
        <Status s={x.status} />
      </p>
      <Raised raised={x.raised} total={x.total} />
      {x.status === 'fully_funded' && (
        <Note
          tone="warn"
          title={x.hold === 'stock' ? 'The shop is out of stock' : 'No delivery address yet'}
          action={
            <Button
              className="btn-s"
              busy={t.busy}
              onClick={async () => {
                if (await t.act(() => api(`/admin/orders/${x.id}/retry`, {}), 'Order sent to the shop'))
                  close();
              }}
            >
              Try again
            </Button>
          }
        >
          It’s sent automatically once this is fixed. If it can’t be, cancel and refund.
        </Note>
      )}
      {live && (
        <div className="stack" style={{ borderTop: '1px solid var(--line)', paddingTop: 18 }}>
          <h3>Cancel and refund</h3>
          <Field label="Reason" hint="Everyone who paid will see this.">
            <Input value={reason} onChange={(e) => set(e.target.value)} />
          </Field>
          <p>
            <Button
              kind="danger"
              disabled={!reason.trim()}
              busy={t.busy}
              onClick={async () => {
                if (
                  await t.act(
                    () => api(`/admin/orders/${x.id}/cancel`, { reason }),
                    'Order cancelled. Refunds are queued.',
                  )
                )
                  close();
              }}
            >
              Cancel order
            </Button>
          </p>
        </div>
      )}
    </>
  );
}
/** The link is shown once and goes only to the contact already on the account. Anyone asking for it to go elsewhere may not be who they say. */
function RecoveryPanel({ x, t }: { x: any; t: Tools }) {
  const [path, setPath] = useState(''),
    url = path && host.shareUrl(path),
    text = `Hello ${x.name}. Here’s your link to choose a new password. It works once, for one day: ${url}`;
  return (
    <>
      <p>
        Send the link only to <strong>{x.phone ?? x.email}</strong>, which is on {x.name}’s account. If they
        ask you to use another number or address, don’t.
      </p>
      {!path ? (
        <p>
          <Button
            busy={t.busy}
            onClick={() =>
              t.act(
                async () => setPath((await api<{ path: string }>(`/admin/recoveries/${x.id}`, {})).path),
                'Link made',
              )
            }
          >
            Make a link
          </Button>
        </p>
      ) : (
        <>
          <div className="urlbox">
            <code>{url}</code>
            <CopyText value={url} label="Copy link" />
          </div>
          <p>
            {x.phone ? (
              <a
                className={btn('leaf')}
                target="_blank"
                rel="noopener noreferrer"
                href={whatsapp(text, x.phone)}
              >
                <WhatsAppIcon />
                Send on WhatsApp
              </a>
            ) : (
              <a
                className={btn()}
                href={`mailto:${x.email}?subject=${encodeURIComponent('Choose a new password')}&body=${encodeURIComponent(text)}`}
              >
                Write an email
              </a>
            )}
          </p>
          <p className="muted small">It won’t be shown again. Making another one cancels this one.</p>
        </>
      )}
    </>
  );
}
/** Checking a request comes before paying it, and recording a transfer comes after making it. */
function GoalPaymentPanel({ x, t, close }: { x: any; t: Tools; close: () => void }) {
  const [text, set] = useState(''),
    [no, setNo] = useState(false),
    go = async (step: string, msg: string) => {
      if (await t.act(() => api(`/admin/goal-payments/${x.id}`, { step, text: text.trim() }), msg)) close();
    };
  return (
    <>
      <p className="serif" style={{ fontSize: 32 }}>
        {rwf(x.amount)}
      </p>
      <dl className="ledger">
        <div>
          <dt>Pay</dt>
          <dd>{x.payee}</dd>
        </div>
        <div>
          <dt>For</dt>
          <dd>{x.purpose}</dd>
        </div>
        <div>
          <dt>{x.kind === 'gift' ? 'How to reach or pay them' : 'Invoice or booking'}</dt>
          <dd>{x.evidence}</dd>
        </div>
        <div>
          <dt>{x.kind === 'gift' ? 'Gift' : 'Goal'}</dt>
          <dd>
            {x.goal}
            {x.url && (
              <>
                {' '}
                (
                <a className="link" href={x.url} target="_blank" rel="noopener noreferrer nofollow">
                  link
                </a>
                )
              </>
            )}
          </dd>
        </div>
        {x.kind === 'gift' && (
          <>
            <div>
              <dt>Price of the gift</dt>
              <dd>{rwf(x.target)}</dd>
            </div>
            <div>
              <dt>People gave</dt>
              <dd>{rwf(x.raised)}</dd>
            </div>
            {x.topped > 0 && (
              <div>
                <dt>{x.owner} pays the seller</dt>
                <dd>{rwf(x.topped)}</dd>
              </div>
            )}
            <div>
              <dt>Seller guests were shown</dt>
              <dd>{x.seller || 'None named'}</dd>
            </div>
          </>
        )}
        <div>
          <dt>Asked by</dt>
          <dd>
            {x.owner} {x.phone}
          </dd>
        </div>
      </dl>
      {x.kind === 'gift' &&
        ['requested', 'approved'].includes(x.status) &&
        x.seller.trim().toLowerCase() !== x.payee.trim().toLowerCase() && (
          <Note tone="warn" title="This isn’t the seller guests saw">
            {x.seller
              ? `They were told ${x.seller}, and this pays ${x.payee}.`
              : `Guests weren’t told who sells it. This pays ${x.payee}.`}{' '}
            Ask {x.owner} why before you approve it.
          </Note>
        )}
      {x.status === 'paid' ? (
        <Note tone="good" title="Paid">
          Reference {x.reference}
        </Note>
      ) : x.status === 'declined' ? (
        <Note title="Declined">{x.note}</Note>
      ) : no ? (
        <>
          <Field label="Why not?" hint="The registry owner will see this. The money stays where it is.">
            <Input value={text} onChange={(e) => set(e.target.value)} />
          </Field>
          <div className="row">
            <Button
              kind="danger"
              busy={t.busy}
              disabled={!text.trim()}
              onClick={() => go('decline', 'Declined')}
            >
              Decline
            </Button>
            <Button kind="quiet" onClick={() => setNo(false)}>
              Back
            </Button>
          </div>
        </>
      ) : x.status === 'requested' ? (
        <>
          <Note>
            {x.kind === 'gift'
              ? 'Before approving, call the seller. Check they’re real, have the gift, and that the price matches.'
              : 'Before approving, call the payee and check the invoice is real, unpaid and matches this goal.'}
          </Note>
          <div className="row">
            <Button busy={t.busy} onClick={() => go('approve', 'Approved')}>
              Approve
            </Button>
            <Button kind="quiet" onClick={() => setNo(true)}>
              Decline
            </Button>
          </div>
        </>
      ) : (
        <>
          <Note tone="warn" title="This doesn’t send money">
            Make the transfer yourself first, then record its reference here.
          </Note>
          <Field label="Transfer reference">
            <Input value={text} onChange={(e) => set(e.target.value)} />
          </Field>
          <div className="row">
            <Button busy={t.busy} disabled={!text.trim()} onClick={() => go('paid', 'Payment recorded')}>
              Record payment
            </Button>
            <Button
              kind="quiet"
              onClick={() => {
                set('');
                setNo(true);
              }}
            >
              Decline
            </Button>
          </div>
        </>
      )}
    </>
  );
}
function TracePanel({ x }: { x: any }) {
  const l = useLoad<any>(`/admin/contributions/${x.contribution}`);
  if (l.error) return <FormError error={l.error} />;
  if (!l.data) return <Skeleton n={3} kind="row" />;
  return (
    <>
      <p>
        <strong>{x.name}</strong> gave {rwf(x.amount)}
      </p>
      <h3>Where it is now</h3>
      <ul className="where">
        {l.data.where.map((w: any, i: number) => (
          <li key={i}>
            <div>
              <strong>{w.name}</strong>
              <p>
                <Status s={w.status}>
                  {({ active: 'Held', spent: 'Spent' } as Record<string, string>)[w.status]}
                </Status>
              </p>
            </div>
            <b className="num">{rwf(w.amount)}</b>
          </li>
        ))}
      </ul>
      <h3>Everything that’s happened</h3>
      <div className="story">
        <ol>
          {l.data.history.map((h: any, i: number) => (
            <li key={i}>
              <span className="muted small">{shortDate(h.at)}</span>
              <p>{h.text}</p>
              <b className="num">{rwf(h.amount)}</b>
            </li>
          ))}
        </ol>
      </div>
    </>
  );
}
function DisputePanel({ x, t, close }: { x: any; t: Tools; close: () => void }) {
  const [resolution, set] = useState(''),
    [refund, setRefund] = useState(false),
    can = !['cancelled', 'refunded'].includes(x.orderStatus);
  return (
    <>
      <div>
        <h3>{x.topic}</h3>
        <p className="muted small">
          {x.openedBy}, {ago(x.at)}
          {x.contact && `, ${x.contact}`}
        </p>
      </div>
      <p className="prose">{x.details}</p>
      <dl className="ledger">
        <div>
          <dt>{x.orderStatus ? 'Gift' : 'Goal'}</dt>
          <dd>{x.item}</dd>
        </div>
        <div>
          <dt>Value</dt>
          <dd>{rwf(x.total)}</dd>
        </div>
        {x.orderStatus && (
          <>
            <div>
              <dt>Shop</dt>
              <dd>
                {x.shop} {x.shopPhone}
              </dd>
            </div>
            <div>
              <dt>Order</dt>
              <dd>
                <Status s={x.orderStatus} />
              </dd>
            </div>
          </>
        )}
      </dl>
      {x.status === 'open' ? (
        <>
          {x.orderStatus && <Note>The shop isn’t paid for this order while the problem is open.</Note>}
          <Field label="What was decided" hint="The person who reported it will see this.">
            <Textarea value={resolution} onChange={(e) => set(e.target.value)} />
          </Field>
          {can && (
            <Toggle
              checked={refund}
              onChange={setRefund}
              label={
                x.orderStatus && !x.single
                  ? 'Cancel the order and refund everyone who paid'
                  : 'Refund the person who reported it'
              }
              hint={
                x.orderStatus && x.single ? 'Everyone else’s part of the gift stays as it is.' : undefined
              }
            />
          )}
          <p>
            <Button
              kind={refund ? 'danger' : 'primary'}
              busy={t.busy}
              disabled={!resolution.trim()}
              onClick={async () => {
                if (
                  await t.act(
                    () => api(`/admin/disputes/${x.id}`, { resolution, refund }),
                    'Problem resolved',
                  )
                )
                  close();
              }}
            >
              {refund ? 'Resolve and refund' : 'Resolve'}
            </Button>
          </p>
        </>
      ) : (
        <Note tone="good" title="Resolved">
          {x.resolution}
        </Note>
      )}
    </>
  );
}
export function AdminShops() {
  const l = useLoad<any[]>('/admin/retailers'),
    a = useAction(),
    say = useToast(),
    [pay, setPay] = useState<any>(null),
    [ref, setRef] = useState(''),
    [stop, setStop] = useState<any>(null);
  const act = (fn: () => Promise<unknown>, msg: string) =>
      a.run(async () => {
        await fn();
        await l.reload();
        say(msg);
        return true;
      }),
    set = (x: any, status: string) =>
      act(
        () => api(`/admin/retailers/${x.id}/status`, { status }),
        status === 'active' ? `${x.name} is live` : `${x.name} is paused`,
      );
  const cols: Col<any>[] = [
    {
      h: 'Shop',
      lead: true,
      csv: (x) => x.name,
      v: (x) => (
        <span className="wide-cell is-mid">
          {x.name}
          <small>{x.tagline}</small>
        </span>
      ),
    },
    {
      h: 'Contact',
      csv: (x) => `${x.contact} ${x.phone ?? x.email ?? ''}`,
      v: (x) => (
        <>
          {x.contact}
          <small>{x.phone ?? x.email}</small>
        </>
      ),
    },
    { h: 'Status', csv: (x) => x.status, v: (x) => <Status s={x.status} /> },
    { h: 'Products', r: true, csv: (x) => x.products, v: (x) => x.products },
    {
      h: 'Delivered',
      r: true,
      csv: (x) => x.sales,
      v: (x) => (
        <>
          {rwf(x.sales)}
          <small>{rwf(x.commission)} commission</small>
        </>
      ),
    },
    { h: 'Commission', csv: (x) => x.commission },
    { h: 'To pay out', r: true, csv: (x) => x.ready, v: (x) => <strong>{rwf(x.ready)}</strong> },
    {
      h: '',
      act: true,
      r: true,
      v: (x) => (
        <span className="row acts">
          {x.ready > 0 && (
            <Button
              className="btn-s"
              onClick={() => {
                a.clear();
                setRef('');
                setPay(x);
              }}
            >
              Record payout
            </Button>
          )}
          {x.status === 'active' ? (
            <Button kind="secondary" className="btn-s" onClick={() => setStop(x)}>
              Pause
            </Button>
          ) : (
            <Button className="btn-s" kind="leaf" busy={a.busy} onClick={() => void set(x, 'active')}>
              {x.status === 'pending' ? 'Approve' : 'Reactivate'}
            </Button>
          )}
        </span>
      ),
    },
  ];
  return (
    <>
      <h1>Shops</h1>
      <div className="bar-tools">
        <Export cols={cols} rows={l.data ?? []} name="shops" />
      </div>
      {l.error ? (
        <Failed error={l.error} retry={l.reload} />
      ) : !l.data ? (
        <Skeleton n={5} kind="row" />
      ) : (
        <Table cols={cols} rows={l.data} empty="No shops yet." />
      )}
      {pay && (
        <Sheet
          title={`Pay ${pay.name}`}
          onClose={() => setPay(null)}
          foot={
            <Button
              busy={a.busy}
              onClick={async () => {
                if (
                  await act(
                    () => api(`/admin/retailers/${pay.id}/payout`, { reference: ref }),
                    'Payout recorded',
                  )
                )
                  setPay(null);
              }}
            >
              Record payout
            </Button>
          }
        >
          <div className="stack">
            <p className="serif" style={{ fontSize: 32 }}>
              {rwf(pay.ready)}
            </p>
            <p>
              For delivered orders with no open problem, after commission. This records a transfer you’ve
              already made from your bank or mobile money account; it doesn’t send money.
            </p>
            <Field label="Transfer reference" error={a.field('reference')}>
              <Input value={ref} onChange={(e) => setRef(e.target.value)} />
            </Field>
            {a.error && !a.error.fields.reference && <FormError error={a.error} />}
          </div>
        </Sheet>
      )}
      {stop && (
        <Confirm
          title={`Pause ${stop.name}?`}
          yes="Pause shop"
          danger
          busy={a.busy}
          error={a.error}
          onClose={() => setStop(null)}
          onYes={() => void set(stop, 'suspended').then((ok) => ok && setStop(null))}
        >
          <p>Its products can’t be added or paid for while it’s paused. Orders already placed carry on.</p>
        </Confirm>
      )}
    </>
  );
}
export function AdminCommission() {
  const l = useLoad<any>('/admin/commissions'),
    a = useAction(),
    say = useToast(),
    [f, set] = useState({ retailerId: '', category: '', rate: '5' }),
    d = l.data;
  if (l.error) return <Failed error={l.error} retry={l.reload} />;
  if (!d) return <Skeleton n={4} kind="row" />;
  const add = () =>
    a.run(async () => {
      const r = Number(f.rate.replace(',', '.'));
      await api('/admin/commissions', {
        retailerId: f.retailerId,
        category: f.category,
        bps: f.rate.trim() && Number.isFinite(r) ? Math.round(r * 100) : null,
      });
      await l.reload();
      say('Rate saved');
    });
  const cols: Col<any>[] = [
    {
      h: 'Order',
      lead: true,
      csv: (x) => x.number,
      v: (x) => (
        <>
          {x.number}
          <small>{x.shop}</small>
        </>
      ),
    },
    { h: 'Shop', csv: (x) => x.shop, v: () => null },
    { h: 'Order value', r: true, csv: (x) => x.base, v: (x) => rwf(x.base) },
    { h: 'Rate', r: true, csv: (x) => x.bps / 100, v: (x) => pct(x.bps) },
    { h: 'Commission', r: true, csv: (x) => x.amount, v: (x) => <strong>{rwf(x.amount)}</strong> },
    { h: 'Delivered', csv: (x) => x.at.slice(0, 10), v: (x) => shortDate(x.at) },
    {
      h: 'Shop paid',
      csv: (x) => x.payout ?? '',
      v: (x) => (x.payout ? <Status s="succeeded">{x.payout}</Status> : <Status s="pending">Not yet</Status>),
    },
  ];
  return (
    <div className="stack-l">
      <h1>Commission</h1>
      <div className="duo">
        <section className="sec">
          <header>
            <h2>Rates</h2>
          </header>
          <p className="muted" style={{ marginBottom: 12 }}>
            The most specific rate wins: shop and category, then shop, then category, then the base rate. An
            order keeps the rate it was placed at.
          </p>
          <Table
            rows={d.rules}
            empty="No rates set."
            cols={[
              {
                h: 'Applies to',
                lead: true,
                v: (x: any) =>
                  x.shop || x.category
                    ? [x.shop, x.category && categoryLabel(x.category)].filter(Boolean).join(', ')
                    : 'Everything else (base rate)',
              },
              { h: 'Rate', r: true, v: (x: any) => <strong>{pct(x.bps)}</strong> },
              {
                h: '',
                act: true,
                r: true,
                v: (x: any) =>
                  (x.shop || x.category) && (
                    <Button
                      kind="secondary"
                      className="btn-s"
                      disabled={a.busy}
                      onClick={() =>
                        void a.run(async () => {
                          await api(`/admin/commissions/${x.id}`, undefined, 'DELETE');
                          await l.reload();
                          say('Rate removed');
                        })
                      }
                    >
                      Remove
                    </Button>
                  ),
              },
            ]}
          />
        </section>
        <section className="panel stack">
          <h2>Set a rate</h2>
          <Field label="Shop">
            <Select value={f.retailerId} onChange={(e) => set({ ...f, retailerId: e.target.value })}>
              <option value="">All shops</option>
              {d.retailers.map((r: any) => (
                <option key={r.id} value={r.id}>
                  {r.name}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Category">
            <Select value={f.category} onChange={(e) => set({ ...f, category: e.target.value })}>
              <option value="">All categories</option>
              {CATEGORIES.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.label}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Rate (%)" error={a.field('bps')}>
            <Input inputMode="decimal" value={f.rate} onChange={(e) => set({ ...f, rate: e.target.value })} />
          </Field>
          {a.error && !a.error.fields.bps && <FormError error={a.error} />}
          <p>
            <Button busy={a.busy} onClick={add}>
              Save rate
            </Button>
          </p>
        </section>
      </div>
      <section className="sec">
        <header>
          <h2>Earned</h2>
          <Export cols={cols} rows={d.records} name="commission" />
        </header>
        <p className="muted" style={{ marginBottom: 12 }}>
          Only delivered orders from partner shops earn commission. Gifts bought on other websites never do.
        </p>
        <Table cols={cols.filter((c) => c.h !== 'Shop')} rows={d.records} empty="No delivered orders yet." />
      </section>
    </div>
  );
}
