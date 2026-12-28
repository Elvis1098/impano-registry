/** Choosing how much to give: a whole gift, what's left of one, or any part. The same everywhere it's asked. */
import { useId } from 'react';
import { partAmounts, rwf } from '../../shared/domain';
import { Field, Money, Stepper } from './index';
export type Way = { kind: 'whole'; qty: number } | { kind: 'rest' } | { kind: 'part'; amount: number | null };
export interface Giveable {
  goal: boolean;
  /** Not for one thing, so there's no “all of it” to cover. */ loose?: boolean;
  parts: boolean;
  several: boolean;
  price: number;
  left: number;
  given: number;
  remaining: number;
  min: number;
}
export const dueFor = (x: Giveable, w: Way) =>
  w.kind === 'whole' ? x.price * w.qty : w.kind === 'rest' ? x.remaining : (w.amount ?? 0);
/** Whole ones can be given while nobody has started on them; after that, what's left of the one being shared. */
export const wholeOk = (x: Giveable) => !x.goal && x.left > 0 && (x.several || x.given === 0),
  restOk = (x: Giveable) => x.parts && x.remaining > 0 && (x.goal || x.given > 0);
export const partOk = (x: Giveable) => x.parts && x.remaining > x.min;
/** Nobody should feel they must cover a fridge, so for dear things the first thing offered is a part. */
export const startWay = (x: Giveable): Way =>
  partOk(x) && (x.goal || x.given > 0 || x.price > 100_000)
    ? { kind: 'part', amount: null }
    : wholeOk(x)
      ? { kind: 'whole', qty: 1 }
      : { kind: 'rest' };
export function HowMuch({
  x,
  way,
  onWay,
  error,
}: {
  x: Giveable;
  way: Way;
  onWay: (w: Way) => void;
  error?: string;
}) {
  const name = useId(),
    one = x.several,
    amount = way.kind === 'part' ? way.amount : null;
  const Row = ({
    on,
    pick,
    label,
    hint,
    sum,
  }: {
    on: boolean;
    pick: () => void;
    label: string;
    hint?: string;
    sum?: number;
  }) => (
    <label className={on ? 'is-on' : ''}>
      <input type="radio" name={name} checked={on} onChange={pick} />
      <i aria-hidden />
      <span>
        <strong>{label}</strong>
        {hint && <small>{hint}</small>}
      </span>
      {sum !== undefined && <b className="num">{rwf(sum)}</b>}
    </label>
  );
  const parts = (
    <div className="how-part">
      <div className="quick">
        {partAmounts(x.loose ? Math.min(x.remaining, 40_000) : x.remaining, 3).map((n) => (
          <button
            key={n}
            type="button"
            aria-pressed={amount === n}
            onClick={() => onWay({ kind: 'part', amount: n })}
          >
            {rwf(n)}
          </button>
        ))}
      </div>
      <Field label="Or type any amount" error={error} hint={`From ${rwf(x.min)} to ${rwf(x.remaining)}`}>
        <Money value={amount} onValue={(n) => onWay({ kind: 'part', amount: n })} />
      </Field>
    </div>
  );
  if (x.goal)
    return (
      <div className="how-much">
        {parts}
        {!x.loose && x.remaining > x.min && (
          <label className="how-all">
            <input
              type="checkbox"
              checked={way.kind === 'rest'}
              onChange={(e) => onWay(e.target.checked ? { kind: 'rest' } : { kind: 'part', amount: null })}
            />
            {x.given ? 'Cover everything that’s left' : 'Cover all of it'}, {rwf(x.remaining)}
          </label>
        )}
      </div>
    );
  return (
    <div className="how-much">
      <div className="choices" role="radiogroup" aria-label="How much to give">
        {wholeOk(x) &&
          Row({
            on: way.kind === 'whole',
            pick: () => onWay({ kind: 'whole', qty: 1 }),
            label: one ? 'A whole one' : 'The whole gift',
            sum: x.price,
          })}
        {restOk(x) &&
          Row({
            on: way.kind === 'rest',
            pick: () => onWay({ kind: 'rest' }),
            label: one ? 'What’s left of the one being shared' : 'Everything that’s left',
            sum: x.remaining,
          })}
        {partOk(x) &&
          Row({
            on: way.kind === 'part',
            pick: () => onWay({ kind: 'part', amount: null }),
            label: one ? 'Part of one' : 'Part of it',
            hint: `Any amount from ${rwf(x.min)}. Others can add theirs.`,
          })}
      </div>
      {way.kind === 'part' && partOk(x) && parts}
      {way.kind === 'whole' && one && x.left > 1 && (
        <div className="field">
          <label>How many?</label>
          <Stepper value={way.qty} max={x.left} onValue={(qty) => onWay({ kind: 'whole', qty })} />
        </div>
      )}
      {way.kind !== 'part' && error && (
        <p className="err" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
