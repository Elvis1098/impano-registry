import { Banknote, Flag, Megaphone, MoreHorizontal, Plus } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router';
import { MAX_GOALS, goalKind, rwf } from '../../shared/domain';
import { api, useAction } from '../lib/api';
import { fullDate, people, plural, shortDate } from '../lib/format';
import { type Goal, type GoalDraft, GoalForm, GoalProgress, When, newGoal } from '../ui/goals';
import {
  Button,
  Choice,
  Empty,
  Field,
  FormError,
  Input,
  Money,
  Note,
  Pic,
  ShareButtons,
  Sheet,
  Status,
  Textarea,
  useToast,
} from '../ui/index';
import { goalUrl } from './Goal';
interface Payout {
  id: string;
  amount: number;
  payee: string;
  purpose: string;
  evidence: string;
  status: 'requested' | 'approved' | 'paid' | 'declined';
  reference: string;
  note: string;
  at: string;
  paidAt: string | null;
}
export type OwnGoal = Goal & {
  updates: { id: string; kind: string; body: string; at: string }[];
  payouts: Payout[];
  available: number;
};
type R = { id: string; slug: string; hosts: string; goals: OwnGoal[] };
const PAYOUT = {
  requested: 'Being checked',
  approved: 'Approved, being paid',
  paid: 'Paid',
  declined: 'Not approved',
};
export function GoalsTab({ r, reload, onMove }: { r: R; reload: () => Promise<void>; onMove: () => void }) {
  const [form, setForm] = useState<{ g: GoalDraft; own?: OwnGoal } | null>(null),
    [news, setNews] = useState<OwnGoal | null>(null),
    [use, setUse] = useState<OwnGoal | null>(null),
    [share, setShare] = useState<OwnGoal | null>(null),
    [drop, setDrop] = useState<OwnGoal | null>(null),
    say = useToast(),
    a = useAction(),
    path = `/me/registries/${r.id}/goals`;
  const status = (g: OwnGoal, s: 'active' | 'closed') =>
    a.run(async () => {
      await api(`${path}/${g.id}`, { status: s }, 'PATCH');
      await reload();
      say(s === 'closed' ? 'Stopped collecting' : 'Collecting again');
    });
  const add = () => setForm({ g: newGoal('travel') });
  return (
    <>
      <div className="row between" style={{ marginBottom: 18 }}>
        <h2>{r.goals.length ? plural(r.goals.length, 'goal') : 'Your goals'}</h2>
        {r.goals.length > 0 && r.goals.length < MAX_GOALS && (
          <Button onClick={add}>
            <Plus size={18} />
            Add a goal
          </Button>
        )}
      </div>
      <FormError error={a.error} />
      {!r.goals.length ? (
        <Empty
          img="/img/s/journey.jpg"
          title="Something a shop can’t deliver?"
          action={
            <Button onClick={add}>
              <Flag size={18} />
              Add a goal
            </Button>
          }
        >
          A flight, school fees, a sewing machine, a few nights away. Say what it’s for, and people give
          whatever they can.
        </Empty>
      ) : (
        <div className="stack" style={{ gap: 22 }}>
          {r.goals.map((g) => (
            <article className="own-goal" key={g.id}>
              <Pic src={g.image} pos={g.imagePos} />
              <div className="stack" style={{ gap: 14 }}>
                <div className="row between" style={{ flexWrap: 'nowrap', alignItems: 'flex-start' }}>
                  <div>
                    <p className="muted small">
                      {goalKind(g.kind).label}
                      {g.visibility === 'private' && ', by link only'}
                    </p>
                    <h3>
                      <Link to={`/r/${r.slug}/goal/${g.id}`}>{g.title}</Link>
                    </h3>
                  </div>
                  <button
                    className="icon-btn"
                    aria-label={`Edit ${g.title}`}
                    onClick={() =>
                      setForm({
                        own: g,
                        g: {
                          kind: g.kind,
                          title: g.title,
                          why: g.why,
                          target: g.target,
                          deadline: g.deadline ?? '',
                          image: g.image === goalKind(g.kind).image ? '' : g.image,
                          imagePos: g.imagePos,
                          visibility: g.visibility,
                        },
                      })
                    }
                  >
                    <MoreHorizontal size={21} />
                  </button>
                </div>
                <GoalProgress g={g} />
                <div className="row" style={{ gap: '6px 18px' }}>
                  {g.state !== 'open' && (
                    <Status s={g.state}>{g.state === 'closed' ? 'Not collecting' : undefined}</Status>
                  )}
                  {g.givers > 0 && <span className="meta">{people(g.givers)}</span>}
                  <When g={g} />
                </div>
                {g.state === 'ended' && g.available > 0 && (
                  <Note tone="warn" title="The date has passed">
                    You can move the date, use the {rwf(g.available)} that’s there, put it towards something
                    else, or remove the goal and refund people. Nothing happens until you choose.
                  </Note>
                )}
                {g.payouts.map((p) => (
                  <div className="payout" key={p.id}>
                    <div>
                      <strong>
                        {rwf(p.amount)} to {p.payee}
                      </strong>
                      <p className="muted small">
                        {p.purpose}
                        {p.reference && `. Reference ${p.reference}`}
                      </p>
                      {p.status === 'declined' && <p className="small">{p.note}</p>}
                    </div>
                    <Status s={p.status}>
                      {PAYOUT[p.status]}
                      {p.paidAt && ` ${shortDate(p.paidAt)}`}
                    </Status>
                  </div>
                ))}
                <div className="row">
                  {g.available > 0 && g.state !== 'open' && (
                    <Button className="btn-s" onClick={() => setUse(g)}>
                      <Banknote size={18} />
                      Use the money
                    </Button>
                  )}
                  <Button kind="secondary" className="btn-s" onClick={() => setShare(g)}>
                    Share
                  </Button>
                  <Button kind="secondary" className="btn-s" onClick={() => setNews(g)}>
                    <Megaphone size={17} />
                    Post news
                  </Button>
                  {g.available > 0 && (
                    <Button kind="quiet" className="btn-s" onClick={onMove}>
                      Move money
                    </Button>
                  )}
                  {(g.state === 'open' || g.state === 'closed') && (
                    <Button
                      kind="quiet"
                      className="btn-s"
                      disabled={a.busy}
                      onClick={() => status(g, g.state === 'open' ? 'closed' : 'active')}
                    >
                      {g.state === 'open' ? 'Stop collecting' : 'Collect again'}
                    </Button>
                  )}
                </div>
              </div>
            </article>
          ))}
        </div>
      )}
      {form && (
        <GoalForm
          start={form.g}
          given={form.own ? form.own.raised + form.own.held : 0}
          signedIn
          onClose={() => setForm(null)}
          foot={
            form.own &&
            !form.own.spent && (
              <Button
                kind="quiet"
                style={{ marginRight: 'auto', color: 'var(--bad)' }}
                onClick={() => {
                  setDrop(form.own!);
                  setForm(null);
                }}
              >
                Remove
              </Button>
            )
          }
          onSave={async (g) => {
            if (form.own) {
              const fixed = form.own.raised + form.own.held > 0,
                { title, kind, ...rest } = g;
              await api(`${path}/${form.own.id}`, fixed ? rest : { title, kind, ...rest }, 'PATCH');
            } else await api(path, g);
            await reload();
            say(form.own ? 'Goal saved' : 'Goal added');
          }}
        />
      )}
      {news && <News g={news} path={path} reload={reload} onClose={() => setNews(null)} />}
      {use && <UseMoney g={use} path={path} reload={reload} onClose={() => setUse(null)} />}
      {drop && <Remove g={drop} path={path} reload={reload} onClose={() => setDrop(null)} />}
      {share && (
        <Sheet title="Share this goal" onClose={() => setShare(null)}>
          <div className="stack">
            <p>
              {share.visibility === 'private'
                ? 'It isn’t on your registry, so only people with this link can see it.'
                : 'This link opens the goal itself. The rest of your registry is one tap away.'}
            </p>
            <div className="urlbox">
              <code>{goalUrl(r.slug, share.id)}</code>
            </div>
            <ShareButtons
              text={`${r.hosts}: ${share.title}. Any amount helps.`}
              url={goalUrl(r.slug, share.id)}
            />
          </div>
        </Sheet>
      )}
    </>
  );
}
function News({
  g,
  path,
  reload,
  onClose,
}: {
  g: OwnGoal;
  path: string;
  reload: () => Promise<void>;
  onClose: () => void;
}) {
  const [body, set] = useState(''),
    a = useAction(),
    say = useToast();
  return (
    <Sheet
      title="Post news"
      onClose={onClose}
      foot={
        <Button
          busy={a.busy}
          onClick={() =>
            a.run(async () => {
              await api(`${path}/${g.id}/updates`, { body });
              await reload();
              say('Posted');
              onClose();
            })
          }
        >
          Post
        </Button>
      }
    >
      <div className="stack">
        <Field
          label="What’s happened?"
          hint={`Shown with “${g.title}”${g.givers ? `, and on the receipts of the ${people(g.givers)} who gave` : ''}.`}
          error={a.field('body')}
        >
          <Textarea
            rows={4}
            maxLength={400}
            value={body}
            placeholder="My visa came through this morning."
            onChange={(e) => set(e.target.value)}
          />
        </Field>
        {a.error && !a.error.fields.body && <FormError error={a.error} />}
      </div>
    </Sheet>
  );
}
/** The pot behind a gift no partner shop sells: whether it's collecting, and paying the seller. */
export function Pot({
  g,
  seller,
  path,
  reload,
  onMove,
}: {
  g: OwnGoal;
  seller: string;
  path: string;
  reload: () => Promise<void>;
  onMove: () => void;
}) {
  const [use, setUse] = useState(false),
    a = useAction(),
    say = useToast(),
    status = (s: 'active' | 'closed') =>
      a.run(async () => {
        await api(`${path}/${g.id}`, { status: s }, 'PATCH');
        await reload();
        say(s === 'closed' ? 'Stopped collecting' : 'Collecting again');
      });
  const short = g.target - g.raised;
  return (
    <div className="pot">
      {g.state === 'closed' && short > 0 && !g.topped && g.available > 0 && (
        <p>
          {rwf(short)} is still missing. If you’ll pay that yourself, we can pay the seller now. If the price
          has dropped, change it on the gift.
        </p>
      )}
      {g.state !== 'reached' && g.decideBy && (
        <p className="muted small">If it isn’t covered by {fullDate(g.decideBy)}, everyone is refunded.</p>
      )}
      {g.state === 'reached' && g.available > 0 && (
        <p>
          <strong>The money is all there.</strong> Tell us who sells it and we’ll pay them. Then you collect
          it.
        </p>
      )}
      {g.payouts.map((p) => (
        <div className="payout" key={p.id}>
          <div>
            <strong>
              {rwf(p.amount)} to {p.payee}
            </strong>
            <p className="muted small">
              {p.purpose}
              {p.reference && `. Reference ${p.reference}`}
            </p>
            {p.status === 'declined' && <p className="small">{p.note}</p>}
          </div>
          <Status s={p.status}>
            {PAYOUT[p.status]}
            {p.paidAt && ` ${shortDate(p.paidAt)}`}
          </Status>
        </div>
      ))}
      <div className="row" style={{ gap: '4px 18px' }}>
        {g.available > 0 && g.state !== 'open' && (
          <Button className="btn-s" onClick={() => setUse(true)}>
            <Banknote size={18} />
            Pay the seller
          </Button>
        )}
        {g.state === 'open' && (
          <button className="link small" disabled={a.busy} onClick={() => status('closed')}>
            Stop collecting
          </button>
        )}
        {g.state === 'closed' && (
          <button className="link small" disabled={a.busy} onClick={() => status('active')}>
            Collect again
          </button>
        )}
        {g.available > 0 && (
          <button className="link small" onClick={onMove}>
            Move the money
          </button>
        )}
      </div>
      <FormError error={a.error} />
      {use && <UseMoney g={g} seller={seller} path={path} reload={reload} onClose={() => setUse(false)} />}
    </div>
  );
}
function UseMoney({
  g,
  seller,
  path,
  reload,
  onClose,
}: {
  g: OwnGoal;
  seller?: string;
  path: string;
  reload: () => Promise<void>;
  onClose: () => void;
}) {
  const [f, set] = useState({
      amount: g.available as number | null,
      payee: seller ?? '',
      purpose: seller === undefined ? '' : g.title,
      evidence: '',
      topUp: false,
    }),
    gift = seller !== undefined,
    short = gift && !g.topped ? g.target - g.raised : 0,
    a = useAction(),
    say = useToast(),
    k = goalKind(g.kind),
    up = (x: Partial<typeof f>) => set({ ...f, ...x });
  return (
    <Sheet
      title={gift ? 'Pay the seller' : 'Use the money'}
      onClose={onClose}
      foot={
        <>
          <Button kind="quiet" onClick={onClose}>
            Cancel
          </Button>
          <Button
            busy={a.busy}
            onClick={() =>
              a.run(async () => {
                await api(`${path}/${g.id}/payouts`, f);
                await reload();
                say('Sent to our team to check');
                onClose();
              })
            }
          >
            Ask for this payment
          </Button>
        </>
      }
    >
      <div className="stack">
        <p>
          Tell us who to pay for <strong>{g.title}</strong>. We check the details, then pay them directly. We
          can’t send it to you as cash.
          {gift && ' Agree with them first how you’ll get it, because we don’t deliver it.'}
        </p>
        <Field
          label="Amount"
          hint={`${rwf(g.available)} is available. You can make several payments.`}
          error={a.field('amount')}
        >
          <Money value={f.amount} onValue={(amount) => up({ amount })} />
        </Field>
        <Field label="Who should be paid?" error={a.field('payee')}>
          <Input
            value={f.payee}
            maxLength={100}
            placeholder={gift ? 'Shop, stall or maker' : k.payee}
            onChange={(e) => up({ payee: e.target.value })}
          />
        </Field>
        <Field label="What for?" error={a.field('purpose')} hint="People who gave will see this.">
          <Input value={f.purpose} maxLength={160} onChange={(e) => up({ purpose: e.target.value })} />
        </Field>
        <Field
          label={gift ? 'Their phone number, MoMo Pay code or invoice' : 'Invoice, booking or student number'}
          error={a.field('evidence')}
          hint="Only our team sees it."
        >
          <Input value={f.evidence} maxLength={120} onChange={(e) => up({ evidence: e.target.value })} />
        </Field>
        {short > 0 && (
          <div className="stack-s">
            <label className="tick">
              <input type="checkbox" checked={f.topUp} onChange={(e) => up({ topUp: e.target.checked })} />
              I’ll pay the seller the other {rwf(short)} myself
            </label>
            <p className="hint">
              The price is {rwf(g.target)}, and {rwf(g.raised)} has been given. We’ll tell the people who
              gave.
            </p>
            {a.field('topUp') && (
              <p className="err" role="alert">
                Tick this to go ahead, or keep collecting.
              </p>
            )}
          </div>
        )}
        <Note tone="warn" title="Test mode">
          An administrator can approve this and record a transfer, but no real money is sent.
        </Note>
        {a.error && !Object.keys(a.error.fields).length && <FormError error={a.error} />}
      </div>
    </Sheet>
  );
}
/** Shared by goals and gifts: what to do with money already given when its purpose goes away. */
export function WhatAboutTheMoney({
  raised,
  givers,
  value,
  onValue,
}: {
  raised: number;
  givers: number;
  value: 'refund' | 'keep';
  onValue: (v: 'refund' | 'keep') => void;
}) {
  return (
    <>
      <p>
        {people(givers)} {givers === 1 ? 'has' : 'have'} given {rwf(raised)} towards this. What should happen
        to it?
      </p>
      <Choice
        name="What happens to the money"
        value={value}
        onValue={onValue}
        options={[
          {
            id: 'keep',
            label: 'Keep what I’m allowed to for something else',
            hint: 'Money given as flexible waits on your Money tab for up to 30 days. Everyone else is refunded.',
          },
          { id: 'refund', label: 'Refund everyone', hint: 'Each person gets back what they gave.' },
        ]}
      />
    </>
  );
}
function Remove({
  g,
  path,
  reload,
  onClose,
}: {
  g: OwnGoal;
  path: string;
  reload: () => Promise<void>;
  onClose: () => void;
}) {
  const [how, set] = useState<'refund' | 'keep'>('keep'),
    a = useAction(),
    say = useToast();
  return (
    <Sheet
      title="Remove this goal?"
      onClose={onClose}
      foot={
        <>
          <Button kind="quiet" onClick={onClose}>
            Not now
          </Button>
          <Button
            kind="danger"
            busy={a.busy}
            onClick={() =>
              a.run(async () => {
                await api(`${path}/${g.id}${g.raised ? `?money=${how}` : ''}`, undefined, 'DELETE');
                await reload();
                say('Goal removed');
                onClose();
              })
            }
          >
            Remove goal
          </Button>
        </>
      }
    >
      <div className="stack">
        {g.raised > 0 ? (
          <WhatAboutTheMoney raised={g.raised} givers={g.givers} value={how} onValue={set} />
        ) : (
          <p>“{g.title}” will disappear from your registry straight away.</p>
        )}
        <FormError error={a.error} />
      </div>
    </Sheet>
  );
}
