/** Personal goals, wherever they appear: as a card for guests, and as the form owners fill in. */
import { CalendarClock } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router';
import { CENTRE, GOAL_KINDS, GOAL_VISIBILITY, goalKind, rwf } from '../../shared/domain';
import { ApiError, useAction } from '../lib/api';
import { countdown, people, percent, shortDate } from '../lib/format';
import {
  Button,
  Choice,
  Field,
  FormError,
  Input,
  Money,
  Note,
  Pic,
  Sheet,
  Textarea,
  Weave,
  btn,
} from './index';
import { PhotoField } from './photo';
export interface Goal {
  id: string;
  kind: string;
  title: string;
  why: string;
  target: number;
  deadline: string | null;
  image: string;
  imagePos: string;
  visibility: 'public' | 'private';
  state: 'open' | 'reached' | 'ended' | 'closed' | 'used';
  raised: number;
  held: number;
  remaining: number;
  spent: number;
  topped: number;
  decideBy: string | null;
  givers: number;
}
export interface GoalDraft {
  kind: string;
  title: string;
  why: string;
  target: number | null;
  deadline: string;
  image: string;
  imagePos: string;
  visibility: 'public' | 'private';
}
export const newGoal = (kind: string): GoalDraft => ({
  kind,
  title: '',
  why: '',
  target: null,
  deadline: '',
  image: '',
  imagePos: CENTRE,
  visibility: 'public',
});
/** Raised, remaining and percentage, always together, so nobody has to do the sum. */
export function GoalProgress({ g, tall }: { g: Goal; tall?: boolean }) {
  const p = percent(g.raised, g.target);
  return (
    <div className="goal-sum">
      <p className="goal-raised">
        <strong>{rwf(g.raised)}</strong>
        <span>of {rwf(g.target)}</span>
      </p>
      <Weave value={g.raised} total={g.target} held={g.held} tall={tall} label="Given so far" />
      <p className="goal-left">
        <span>{p}% there</span>
        <span>{g.raised >= g.target ? 'Reached' : `${rwf(g.target - g.raised)} to go`}</span>
      </p>
    </div>
  );
}
export const goalClosed = (g: Goal) =>
  ({
    open: '',
    reached: 'It’s reached. Thank you!',
    used: 'It’s reached, and the money has been used.',
    ended: 'The date has passed, so this isn’t collecting any more.',
    closed: 'This isn’t collecting any more.',
  })[g.state];
export const When = ({ g }: { g: Goal }) => {
  if (!g.deadline || g.state !== 'open') return null;
  const c = countdown(g.deadline);
  return (
    <p className="meta row" style={{ gap: 7 }}>
      <CalendarClock size={16} aria-hidden />
      Needed by {shortDate(g.deadline)}
      {c && <span>({c.toLowerCase()})</span>}
    </p>
  );
};
export function GoalCard({
  g,
  slug,
  wide,
  closed,
}: {
  g: Goal;
  slug: string;
  wide?: boolean;
  closed?: boolean;
}) {
  const open = g.state === 'open' && !closed;
  return (
    <article className={`goal ${wide ? 'is-wide' : ''} ${open ? '' : 'is-done'}`}>
      <div className="shot">
        <Pic src={g.image} pos={g.imagePos} />
      </div>
      <div className="body">
        <p className="meta">{goalKind(g.kind).label}</p>
        <h3>
          <Link to={`/r/${slug}/goal/${g.id}`}>{g.title}</Link>
        </h3>
        {g.why && <p className="why">{g.why}</p>}
        <GoalProgress g={g} tall={wide} />
        <When g={g} />
        {!open && !!goalClosed(g) && <p className="meta">{goalClosed(g)}</p>}
        <div className="row between">
          {open ? (
            <Link className={btn()} to={`/r/${slug}/give/${g.id}`}>
              Help make it happen
            </Link>
          ) : (
            <span />
          )}
          {g.givers > 0 && <span className="meta">{people(g.givers)} so far</span>}
        </div>
      </div>
    </article>
  );
}
export function GoalForm({
  start,
  chosen,
  given = 0,
  signedIn,
  onSave,
  onClose,
  foot,
}: {
  start: GoalDraft;
  /** The kind was picked a moment ago, so it's shown rather than asked again. */ chosen?: boolean;
  given?: number;
  signedIn: boolean;
  onSave: (g: GoalDraft) => Promise<unknown>;
  onClose: () => void;
  foot?: React.ReactNode;
}) {
  const [g, set] = useState(start),
    up = (x: Partial<GoalDraft>) => set((o) => ({ ...o, ...x })),
    a = useAction(),
    k = goalKind(g.kind),
    edit = !!start.title,
    [pick, setPick] = useState(edit || !chosen);
  const save = () =>
    a.run(async () => {
      const f: Record<string, string> = {};
      if (!g.title.trim()) f.title = 'Say what you’re raising money for.';
      if (!g.target || g.target < 5000) f.target = 'Enter at least 5,000 RWF.';
      if (Object.keys(f).length) throw new ApiError(422, 'invalid', '', f);
      await onSave({ ...g, title: g.title.trim() });
      onClose();
    });
  return (
    <Sheet
      title={edit ? 'Edit this goal' : 'Add a goal'}
      onClose={onClose}
      foot={
        <>
          {foot}
          <Button kind="quiet" onClick={onClose}>
            Cancel
          </Button>
          <Button busy={a.busy} onClick={save}>
            {edit ? 'Save goal' : 'Add this goal'}
          </Button>
        </>
      }
    >
      <div className="stack">
        {given > 0 ? (
          <Note>
            People have already given {rwf(given)}, so what this is for can’t change. You can raise the target
            or move the date, and we’ll tell them.
          </Note>
        ) : !pick ? (
          <p className="row">
            <strong>{k.label}</strong>
            <button type="button" className="link small" onClick={() => setPick(true)}>
              Change
            </button>
          </p>
        ) : (
          <div className="field">
            <span className="field-name">What kind of goal is it?</span>
            <div className="wrap-chips" role="group" aria-label="Kind of goal">
              {GOAL_KINDS.map((x) => (
                <button
                  key={x.id}
                  type="button"
                  aria-pressed={g.kind === x.id}
                  onClick={() => up({ kind: x.id })}
                >
                  {x.label}
                </button>
              ))}
            </div>
          </div>
        )}
        <Field label="What are you raising money for?" error={a.field('title')}>
          <Input
            value={g.title}
            maxLength={80}
            disabled={given > 0}
            placeholder={k.title}
            onChange={(e) => up({ title: e.target.value })}
          />
        </Field>
        <Field label="How much do you need?" error={a.field('target')}>
          <Money value={g.target} onValue={(target) => up({ target })} />
        </Field>
        <Field
          label="Why does it matter to you?"
          optional
          error={a.field('why')}
          hint="A few honest lines do more than a long story."
        >
          <Textarea
            rows={4}
            maxLength={1200}
            placeholder={k.why}
            value={g.why}
            onChange={(e) => up({ why: e.target.value })}
          />
        </Field>
        <Field
          label="When do you need it by?"
          optional
          error={a.field('deadline')}
          hint="Giving stops after this day. You can move it."
        >
          <Input type="date" value={g.deadline} onChange={(e) => up({ deadline: e.target.value })} />
        </Field>
        <PhotoField
          label="Photo"
          value={{ src: g.image, pos: g.imagePos }}
          usual={k.image}
          signedIn={signedIn}
          onChange={(p) => up({ image: p.src, imagePos: p.pos })}
        />
        <div className="field">
          <span className="field-name">Who can see it?</span>
          <Choice
            name="Who can see this goal"
            value={g.visibility}
            onValue={(visibility) => up({ visibility })}
            options={GOAL_VISIBILITY.map((v) => ({ id: v.id, label: v.label, hint: v.hint }))}
          />
        </div>
        <p className="muted small">
          People can give any amount. When it’s time to use the money, we pay the{' '}
          {k.id === 'other' ? 'person or company you owe' : k.payee.toLowerCase()} directly. It isn’t paid out
          as cash.
        </p>
        {a.error && !['title', 'target', 'why', 'deadline'].some((x) => a.error!.fields[x]) && (
          <FormError error={a.error} />
        )}
      </div>
    </Sheet>
  );
}
