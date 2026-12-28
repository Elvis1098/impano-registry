/** Where an owner's money is, what may move, and what a move would do before it's done. */
import { ArrowRight, Shuffle } from 'lucide-react';
import { useEffect, useState } from 'react';
import { ORDER_STATUS, type OrderStatus, rwf } from '../../shared/domain';
import { ApiError, api, useAction, useLoad } from '../lib/api';
import { ago, people, shortDate } from '../lib/format';
import {
  Button,
  Confirm,
  Empty,
  Failed,
  Field,
  FormError,
  Input,
  Money,
  Note,
  Pic,
  Sheet,
  Skeleton,
  Status,
  Toggle,
  Weave,
  useToast,
} from '../ui/index';
interface Place {
  kind: 'item' | 'goal' | 'waiting';
  id: string;
  name: string;
  image: string;
  total: number;
  raised: number;
  remaining: number;
  gift?: boolean;
}
const whatIs = (p: Place) => (p.kind === 'goal' && !p.gift ? 'Goal' : 'Gift');
interface Source extends Place {
  /** Given for the owner to place, not left over from something. */ firstTime?: boolean;
  flexible: number;
  specific: number;
  canMove: number;
  canAsk: number;
  askPeople: number;
  asked: number;
}
interface Part {
  id: string;
  amount: number;
  moved: number;
  decision: string;
  at: string | null;
  name: string | null;
}
interface Now {
  kind: string;
  name: string;
  amount: number;
  status: string;
  orderStatus: string | null;
  payoutStatus: string | null;
}
interface MoneyMap {
  totals: Record<
    | 'contributed'
    | 'gifts'
    | 'goals'
    | 'waiting'
    | 'refunding'
    | 'refunded'
    | 'flexible'
    | 'specific'
    | 'canMove',
    number
  >;
  waitingUntil: string | null;
  sources: Source[];
  targets: Place[];
  closedTargets: { name: string; why: string }[];
  moves: {
    id: string;
    from: string;
    to: string;
    reason: string;
    status: string;
    at: string;
    closesAt: string;
    parts: Part[];
  }[];
  contributions: {
    id: string;
    name: string | null;
    amount: number;
    preference: string;
    status: string;
    at: string;
    purpose: string;
    now: Now[];
  }[];
}
const SAID: Record<string, string> = {
  pre_agreed: 'Allowed when they gave',
  waiting: 'Waiting for an answer',
  agreed: 'Agreed',
  kept: 'Kept it where it was',
  refund: 'Asked for a refund',
  no_answer: 'Didn’t answer, so it stayed',
  withdrawn: 'Question withdrawn',
  void: 'Already used',
};
const hidden = 'Someone who’d rather not say';
const nowText = (n: Now) =>
  n.status === 'refunded'
    ? 'refunded'
    : n.status === 'refund_due'
      ? 'being refunded'
      : n.kind === 'waiting'
        ? 'waiting for you to choose'
        : n.kind === 'goal'
          ? n.status === 'spent'
            ? 'used'
            : n.payoutStatus
              ? 'being paid out'
              : 'set aside'
          : ['gift_selected', 'awaiting_contributions'].includes(n.orderStatus ?? '')
            ? 'set aside, not bought yet'
            : (ORDER_STATUS[n.orderStatus as OrderStatus]?.label ?? '').toLowerCase();
export function MoneyTab({ id, onChange }: { id: string; onChange: () => Promise<void> }) {
  const l = useLoad<MoneyMap>(`/me/registries/${id}/money`),
    [from, setFrom] = useState<Source | null>(null),
    [stop, setStop] = useState<string | null>(null),
    a = useAction(),
    say = useToast(),
    d = l.data;
  if (l.error) return <Failed error={l.error} retry={l.reload} />;
  if (!d) return <Skeleton n={4} kind="row" />;
  if (!d.contributions.length)
    return (
      <Empty title="No money yet">
        When people give, you’ll see here what each amount is for and whether you may use it for something
        else.
      </Empty>
    );
  const t = d.totals,
    live = t.flexible + t.specific,
    wait = d.sources.find((s) => s.kind === 'waiting'),
    rest = d.sources.filter((s) => s.kind !== 'waiting'),
    done = async () => {
      await l.reload();
      await onChange();
    };
  return (
    <div className="stack-l">
      <section className="stack">
        <dl className="facts">
          <div>
            <dd>{rwf(t.contributed)}</dd>
            <dt>given in total</dt>
          </div>
          <div>
            <dd>{rwf(t.gifts)}</dd>
            <dt>with gifts</dt>
          </div>
          <div>
            <dd>{rwf(t.goals)}</dd>
            <dt>with goals</dt>
          </div>
          {t.refunding + t.refunded > 0 && (
            <div>
              <dd>{rwf(t.refunding + t.refunded)}</dd>
              <dt>{t.refunding ? 'refunded or on its way back' : 'refunded'}</dt>
            </div>
          )}
        </dl>
        {live > 0 && (
          <div className="flex-bar">
            <div aria-hidden>
              <i style={{ flexGrow: t.flexible }} />
              <b style={{ flexGrow: t.specific }} />
            </div>
            <p>
              <span>
                <i />
                <strong>{rwf(t.flexible)}</strong> flexible.{' '}
                {t.canMove < t.flexible
                  ? t.canMove
                    ? `${rwf(t.canMove)} of it can move now`
                    : 'It’s already in use'
                  : 'You may move it'}
              </span>
              <span>
                <b />
                <strong>{rwf(t.specific)}</strong> for one thing only. You have to ask first
              </span>
            </p>
          </div>
        )}
      </section>
      {wait && (
        <Note
          tone="warn"
          title={`${rwf(wait.raised)} is waiting for you to choose`}
          action={
            <Button className="btn-s" onClick={() => setFrom(wait)}>
              Choose what it’s for
            </Button>
          }
        >
          {wait.firstTime
            ? 'People gave it for anything on your list.'
            : 'People said you could choose where it goes.'}{' '}
          If you don’t choose by {d.waitingUntil && shortDate(d.waitingUntil)}, it’s refunded to them.
        </Note>
      )}
      <section>
        <h2 className="sub">Where it is</h2>
        {rest.map((s) => {
          const can = s.canMove + s.canAsk > 0;
          return (
            <div className="own-row" key={s.kind + s.id}>
              <Pic src={s.image} />
              <div>
                <h3>{s.name}</h3>
                <p className="muted small">
                  {whatIs(s)}, {rwf(s.raised)} of {rwf(s.total)}
                </p>
                {s.raised > 0 && (
                  <p className="small" style={{ marginTop: 3 }}>
                    {s.flexible > 0 && `${rwf(s.flexible)} flexible`}
                    {s.flexible > 0 && s.specific > 0 && ', '}
                    {s.specific > 0 && `${rwf(s.specific)} only for this`}
                    {s.asked > 0 && `. ${rwf(s.asked)} waiting for an answer`}
                  </p>
                )}
              </div>
              {can ? (
                <Button
                  kind="secondary"
                  className="btn-s"
                  onClick={() => setFrom(s)}
                  aria-label={`Move money from ${s.name}`}
                >
                  <Shuffle size={16} />
                  Move
                </Button>
              ) : (
                <span className="muted small">
                  {s.raised > 0 ? (s.asked ? '' : 'In use') : 'Nothing yet'}
                </span>
              )}
            </div>
          );
        })}
      </section>
      {!!d.moves.length && (
        <section>
          <h2 className="sub">Moves and questions</h2>
          {d.moves.map((m) => {
            const yes = m.parts.filter((p) => p.moved).reduce((n, p) => n + p.moved, 0),
              open = m.parts.filter((p) => p.decision === 'waiting');
            return (
              <details className="move" key={m.id} open={m.status === 'asking'}>
                <summary>
                  <span>
                    <strong>{m.from || 'Waiting money'}</strong> <ArrowRight size={15} aria-label="to" />{' '}
                    <strong>{m.to}</strong>
                    <small>
                      {shortDate(m.at)}. {yes ? `${rwf(yes)} moved` : 'Nothing moved'}
                      {open.length
                        ? `, ${people(open.length)} still to answer by ${shortDate(m.closesAt)}`
                        : ''}
                    </small>
                  </span>
                  <Status s={m.status}>
                    {m.status === 'asking'
                      ? 'Waiting for answers'
                      : m.status === 'withdrawn'
                        ? 'Withdrawn'
                        : 'Finished'}
                  </Status>
                </summary>
                {m.reason && <p className="note-q">“{m.reason}”</p>}
                <ul>
                  {m.parts.map((p) => (
                    <li key={p.id}>
                      <span>{p.name ?? hidden}</span>
                      <span className="muted">{SAID[p.decision]}</span>
                      <b className="num">{rwf(p.amount)}</b>
                    </li>
                  ))}
                </ul>
                {m.status === 'asking' && (
                  <p style={{ marginTop: 10 }}>
                    <button
                      className="link small"
                      onClick={() => {
                        a.clear();
                        setStop(m.id);
                      }}
                    >
                      Withdraw the question
                    </button>
                  </p>
                )}
              </details>
            );
          })}
        </section>
      )}
      <section>
        <h2 className="sub">Every contribution</h2>
        <p className="muted small">What each person gave for never changes, even if their money moves.</p>
        <ul className="ins">
          {d.contributions.map((c) => (
            <li key={c.id}>
              <div>
                <strong>{c.name ?? hidden}</strong>
                <p className="muted small">
                  For {c.purpose}, {ago(c.at)}
                </p>
                {c.now.map((n, i) => (
                  <p className="small" key={i}>
                    {c.now.length > 1 && `${rwf(n.amount)} `}
                    {n.name !== c.purpose && n.kind !== 'waiting'
                      ? `Now with ${n.name}, ${nowText(n)}`
                      : `${nowText(n)[0]?.toUpperCase() ?? ''}${nowText(n).slice(1)}`}
                  </p>
                ))}
              </div>
              <div className="r">
                <strong className="num">{rwf(c.amount)}</strong>
                <small>{c.preference === 'flexible' ? 'You may move it' : 'Only for this'}</small>
              </div>
            </li>
          ))}
        </ul>
      </section>
      {from && <Move id={id} from={from} d={d} onClose={() => setFrom(null)} onDone={done} />}
      {stop && (
        <Confirm
          title="Withdraw this question?"
          yes="Withdraw"
          busy={a.busy}
          error={a.error}
          onClose={() => setStop(null)}
          onYes={() =>
            a.run(async () => {
              await api(`/me/registries/${id}/moves/${stop}/withdraw`, {});
              await done();
              say('Question withdrawn');
              setStop(null);
            })
          }
        >
          <p>
            Anyone who hasn’t answered keeps their gift where it is. Money that has already moved stays moved.
          </p>
        </Confirm>
      )}
    </div>
  );
}
interface Plan {
  from: Place;
  to: Place;
  amount: number;
  people: number;
  askPeople: number;
  askAmount: number;
  after: { from: number; to: number; toRemaining: number; ifAllAgree: number };
  completes: boolean;
  stamp: string;
}
function Move({
  id,
  from,
  d,
  onClose,
  onDone,
}: {
  id: string;
  from: Source;
  d: MoneyMap;
  onClose: () => void;
  onDone: () => Promise<void>;
}) {
  const targets = d.targets.filter((t) => !(t.kind === from.kind && t.id === from.id)),
    [to, setTo] = useState<Place | null>(null),
    most = Math.min(from.canMove, to?.remaining ?? from.canMove),
    [amount, setAmount] = useState<number | null>(from.canMove),
    [ask, setAsk] = useState(!from.canMove),
    [reason, setReason] = useState(''),
    [plan, setPlan] = useState<Plan | null>(null),
    a = useAction(),
    say = useToast();
  useEffect(() => {
    if (to) setAmount((n) => Math.min(n ?? 0, most));
  }, [to]); // eslint-disable-line
  const where = from.kind === 'waiting' ? 'this money' : from.name,
    body = () => ({
      from: { kind: from.kind, id: from.id },
      to: { kind: to!.kind, id: to!.id },
      amount: amount ?? 0,
      ask,
      reason,
    });
  const look = () =>
    a.run(async () => {
      if (!to) throw new ApiError(422, 'to', 'Choose where the money should go.');
      setPlan(await api<Plan>(`/me/registries/${id}/moves/preview`, body()));
    });
  const go = () =>
    a.run(async () => {
      try {
        const r = await api<{ moved: number; asked: number }>(`/me/registries/${id}/moves`, {
          ...body(),
          stamp: plan!.stamp,
        });
        await onDone();
        say(
          r.moved
            ? `${rwf(r.moved)} moved${r.asked ? `. We’ve asked ${people(r.asked)}` : ''}`
            : `We’ve asked ${people(r.asked)}`,
        );
        onClose();
      } catch (e) {
        if ((e as ApiError).code === 'changed') setPlan(null);
        throw e;
      }
    });
  if (plan)
    return (
      <Sheet
        title="Check before you confirm"
        onClose={onClose}
        foot={
          <>
            <Button
              kind="quiet"
              onClick={() => {
                setPlan(null);
                a.clear();
              }}
            >
              Back
            </Button>
            <Button busy={a.busy} onClick={go}>
              {plan.amount ? `Move ${rwf(plan.amount)}` : `Ask ${people(plan.askPeople)}`}
            </Button>
          </>
        }
      >
        <div className="stack">
          <div className="effect">
            {[
              { p: plan.from, after: plan.after.from, t: 'From' },
              { p: plan.to, after: plan.after.to, t: 'To' },
            ].map((x) => (
              <div key={x.t}>
                <p className="muted small">{x.t}</p>
                <h3>{x.p.kind === 'waiting' ? 'Money waiting' : x.p.name}</h3>
                <p className="num">
                  <s>{rwf(x.p.raised)}</s> <strong>{rwf(x.after)}</strong>
                </p>
                {x.p.kind !== 'waiting' && (
                  <>
                    <Weave value={x.after} total={x.p.total} label={`${x.p.name} after the move`} />
                    <p className="muted small">
                      {x.after >= x.p.total ? 'Fully funded' : `${rwf(x.p.total - x.after)} to go`}
                    </p>
                  </>
                )}
              </div>
            ))}
          </div>
          <ul className="effects">
            {plan.amount > 0 && (
              <li>
                <strong>{people(plan.people)}</strong> said their money could move. We’ll tell{' '}
                {plan.people === 1 ? 'them' : 'each of them'} where it went.
              </li>
            )}
            {plan.askPeople > 0 && (
              <li>
                <strong>{people(plan.askPeople)}</strong> gave {rwf(plan.askAmount)} only for {where}. We’ll
                ask, and nothing of theirs moves without a yes. If{' '}
                {plan.askPeople === 1 ? 'they agree' : 'they all agree'}, {plan.to.name} reaches{' '}
                {rwf(plan.after.ifAllAgree)}.
              </li>
            )}
            {plan.completes ? (
              <li>
                {plan.to.gift
                  ? 'This covers the full price. It isn’t bought until you tell us who to pay, and we pay them.'
                  : plan.to.kind === 'goal'
                    ? 'This reaches the goal. It isn’t paid to anyone until you ask for a payment.'
                    : 'This covers the full price, so we’ll check stock and send the order to the shop. It’s only bought once the shop confirms.'}
              </li>
            ) : (
              <li>Moving money doesn’t buy anything by itself.</li>
            )}
            {plan.from.kind === 'item' && plan.after.from === 0 && (
              <li>{plan.from.name} stays on your registry with nothing raised.</li>
            )}
          </ul>
          <FormError error={a.error} />
        </div>
      </Sheet>
    );
  return (
    <Sheet
      title={from.kind === 'waiting' ? 'Choose what it’s for' : 'Move money'}
      onClose={onClose}
      foot={
        <>
          <Button kind="quiet" onClick={onClose}>
            Cancel
          </Button>
          <Button busy={a.busy} onClick={look} disabled={!targets.length}>
            See what would happen
          </Button>
        </>
      }
    >
      <div className="stack">
        {from.kind !== 'waiting' && (
          <p>
            From <strong>{from.name}</strong>.{' '}
            {from.canMove
              ? `${rwf(from.canMove)} may move now.`
              : 'Nobody has said their money may move, so you’ll need to ask.'}
          </p>
        )}
        {!targets.length ? (
          <Note title="Nowhere to move it to yet">Add another gift or goal first, then come back.</Note>
        ) : (
          <div className="field">
            <span className="field-name">Where should it go?</span>
            <div className="choices targets" role="radiogroup" aria-label="Where should it go?">
              {targets.map((t) => (
                <label key={t.id} className={to?.id === t.id ? 'is-on' : ''}>
                  <input
                    type="radio"
                    name="to"
                    checked={to?.id === t.id}
                    onChange={() => {
                      setTo(t);
                      a.clear();
                    }}
                  />
                  <i aria-hidden />
                  <Pic src={t.image} />
                  <span>
                    <strong>{t.name}</strong>
                    <small>
                      {whatIs(t)}, {rwf(t.remaining)} still needed
                    </small>
                  </span>
                </label>
              ))}
            </div>
            {d.closedTargets.length > 0 && (
              <details className="small muted">
                <summary>Why isn’t everything listed?</summary>
                {d.closedTargets.map((c, i) => (
                  <p key={i}>
                    {c.name}: {c.why}
                  </p>
                ))}
              </details>
            )}
          </div>
        )}
        {from.canMove > 0 && targets.length > 0 && (
          <Field label="How much?" hint={`Up to ${rwf(most)}`} error={a.field('amount')}>
            <Money value={amount} onValue={setAmount} />
          </Field>
        )}
        {from.canAsk > 0 && (
          <Toggle
            checked={ask}
            disabled={!from.canMove}
            onChange={setAsk}
            label={`Also ask the ${from.askPeople === 1 ? 'person' : people(from.askPeople)} whose money is only for this`}
            hint={`${rwf(from.canAsk)}${from.askPeople === 1 ? '. They' : ' in total. Each of them'} can agree, say no, or ask for a refund.`}
          />
        )}
        {targets.length > 0 && (
          <Field label="Why the change?" optional hint="Everyone affected will see this.">
            <Input
              value={reason}
              maxLength={200}
              placeholder="My sister is giving us her fridge."
              onChange={(e) => setReason(e.target.value)}
            />
          </Field>
        )}
        {a.error && !a.error.fields.amount && <FormError error={a.error} />}
      </div>
    </Sheet>
  );
}
