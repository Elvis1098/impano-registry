import { ArrowLeft, Flag, Gift, Pencil, Trash2 } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router';
import { GOAL_KINDS, MAX_GOALS, OCCASIONS, PRIVACY, goalKind, occasion, rwf } from '../../shared/domain';
import { ApiError, api, useAction } from '../lib/api';
import { isPast, plural } from '../lib/format';
import { useSession } from '../lib/session';
import { Catalogue, type Product } from '../ui/gifts';
import { Button, Choice, Field, FormError, Input, Note, Pic, Sheet, Textarea, Toggle } from '../ui/index';
import { type GoalDraft, GoalForm, newGoal } from '../ui/goals';
import { PhotoField } from '../ui/photo';
import { GiftForm, type OwnGift, OwnGifts, fromDraft, keepPhoto, toApi, toDraft } from './OwnGift';
import { AuthFields } from './Auth';
import { Mast } from './Registry';
import { type Draft, type DraftItem, clearDraft, loadDraft, sameItem, saveDraft } from './draft';
const GoalLine = ({ g, onEdit, onRemove }: { g: GoalDraft; onEdit?: () => void; onRemove: () => void }) => (
  <div className="own-row">
    <Pic src={g.image || goalKind(g.kind).image} pos={g.image ? g.imagePos : undefined} />
    <div>
      <strong>{g.title}</strong>
      <p className="muted small">
        Goal, {rwf(g.target ?? 0)}
        {g.visibility === 'private' && ', by link only'}
      </p>
    </div>
    <span className="row" style={{ gap: 0, flexWrap: 'nowrap' }}>
      {onEdit && (
        <button className="icon-btn" aria-label={`Edit ${g.title}`} onClick={onEdit}>
          <Pencil size={18} />
        </button>
      )}
      <button className="icon-btn" aria-label={`Remove ${g.title}`} onClick={onRemove}>
        <Trash2 size={18} />
      </button>
    </span>
  </div>
);
const FIRST: Record<string, string> = { baby: 'baby', graduation: 'tech' };
export default function Create() {
  const [sp] = useSearchParams(),
    nav = useNavigate(),
    { session } = useSession(),
    pre = sp.get('for');
  const [d, setD] = useState<Draft>(() => {
    const x = loadDraft();
    return pre && OCCASIONS.some((o) => o.id === pre) ? { ...x, occasion: pre, step: x.step || 1 } : x;
  });
  const [err, setErr] = useState<Record<string, string>>({}),
    [basket, setBasket] = useState(false),
    [what, setWhat] = useState<'gifts' | 'goals'>(
      d.goals.length || (d.occasion === 'milestone' && !d.items.length) ? 'goals' : 'gifts',
    ),
    [goal, setGoal] = useState<{ g: GoalDraft; at: number } | null>(null),
    [fix, setFix] = useState<DraftItem | null>(null),
    [mode, setMode] = useState<'signup' | 'login'>('signup'),
    a = useAction(),
    top = useRef<HTMLHeadingElement>(null),
    first = useRef(true);
  const up = (x: Partial<Draft>) => setD((o) => ({ ...o, ...x }));
  useEffect(() => saveDraft(d), [d]);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    window.scrollTo(0, 0);
    top.current?.focus({ preventScroll: true });
  }, [d.step]);
  const picked = useMemo(
      () => new Set(d.items.flatMap((i) => (i.productId ? [i.productId] : []))),
      [d.items],
    ),
    total =
      d.items.reduce((s, i) => s + i.price * (i.qty ?? 1), 0) +
      d.goals.reduce((s, g) => s + (g.target ?? 0), 0),
    o = occasion(d.occasion),
    count = d.items.length + d.goals.length;
  const toggle = (p: Product) =>
    up({
      items: picked.has(p.id)
        ? d.items.filter((i) => i.productId !== p.id)
        : [
            ...d.items,
            {
              source: 'partner',
              productId: p.id,
              name: p.name,
              image: p.image,
              price: p.price,
              seller: p.seller,
            },
          ],
    });
  const own = d.items.filter((i) => i.source !== 'partner'),
    add = async (g: OwnGift) => {
      const i = toDraft(g);
      if (d.items.some((x) => sameItem(x, i)))
        throw new ApiError(409, 'duplicate', 'You’ve already added a gift with this name.');
      up({ items: [...d.items, i] });
    };
  const publish = () =>
    a.run(async () => {
      const { step: _s, items, goals: gs, ...rest } = d,
        cover = await keepPhoto(rest.cover),
        goals: GoalDraft[] = [];
      for (const g of gs) goals.push({ ...g, image: await keepPhoto(g.image) });
      const list: object[] = [];
      for (const i of items)
        list.push(
          i.source === 'partner'
            ? { source: 'partner', productId: i.productId }
            : toApi({ ...fromDraft(i), image: await keepPhoto(i.image) }),
        );
      const r = await api<{ id: string }>('/me/registries', { ...rest, cover, goals, items: list });
      clearDraft();
      nav(`/me/r/${r.id}?tab=share&new=1`, { replace: true });
    });
  /** Which gift stopped it from publishing, if it was one, so it can be put right or left out from here. */
  const culprit = useMemo(() => {
    const m =
      a.error &&
      Object.entries(a.error.fields)
        .map(([k, v]) => [/^items\.(\d+)\b/.exec(k)?.[1], v] as const)
        .find(([k]) => k !== undefined);
    if (m) return { item: d.items[+m[0]!], why: m[1] };
    const item =
      a.error &&
      ['item_gone', 'duplicate'].includes(a.error.code) &&
      d.items.find((i) => i.source === 'partner' && a.error!.message.startsWith(i.name));
    return item ? { item, why: a.error!.message } : null;
  }, [a.error]); // eslint-disable-line
  const next = () => {
    if (d.step === 1) {
      const x: Record<string, string> = {};
      if (!d.title.trim()) x.title = 'Give your registry a title.';
      if (!d.hosts.trim()) x.hosts = 'Tell guests who it’s for.';
      setErr(x);
      if (Object.keys(x).length) return;
    }
    up({ step: d.step + 1 });
  };
  if (session?.user && session.user.role !== 'customer')
    return (
      <div className="wrap narrow page">
        <Note title="Registries belong to personal accounts">
          You’re signed in as a {session.user.role === 'admin' ? 'platform administrator' : 'shop'}. Sign out
          to create a registry.
        </Note>
      </div>
    );
  const H = ({ children }: { children: string }) => (
    <h1 ref={top} tabIndex={-1} style={{ fontSize: 'clamp(34px,5vw,54px)', outline: 'none' }}>
      {children}
    </h1>
  );
  return (
    <>
      <div className={`wrap page ${d.step === 0 || d.step === 2 ? '' : 'narrow'}`}>
        <div className="stack" style={{ gap: 26 }}>
          <ol className="steps" aria-label={`Step ${d.step + 1} of 4`}>
            {[0, 1, 2, 3].map((i) => (
              <li key={i} className={i <= d.step ? 'is-on' : ''} />
            ))}
          </ol>
          {d.step === 0 && (
            <>
              {H({ children: 'What’s the occasion?' })}
              <div className="occ-pick">
                {OCCASIONS.map((x) => (
                  <button
                    key={x.id}
                    aria-pressed={d.occasion === x.id}
                    onClick={() => (
                      up({ occasion: x.id, step: 1 }),
                      setWhat(x.id === 'milestone' && !d.items.length ? 'goals' : 'gifts')
                    )}
                  >
                    <Pic src={`/img/s/${x.cover}.jpg`} />
                    <b>{x.label}</b>
                  </button>
                ))}
              </div>
            </>
          )}
          {d.step === 1 && (
            <>
              {H({ children: 'Tell guests what it’s for' })}
              <PhotoField
                label="Cover photo"
                hint="Use a photo of you if you can. People give more easily when they recognise who it’s for. You can skip this for now."
                value={{ src: d.cover, pos: d.coverPos }}
                usual={`/img/s/${o.cover}.jpg`}
                signedIn={!!session?.user}
                onChange={(p) => up({ cover: p.src, coverPos: p.pos })}
                caption={() => (
                  <div className="frame-title">
                    <b>{d.title || o.prompt}</b>
                  </div>
                )}
              />
              <Field label="Title" error={err.title}>
                <Input
                  value={d.title}
                  placeholder={o.prompt}
                  maxLength={80}
                  onChange={(e) => up({ title: e.target.value })}
                />
              </Field>
              <Field
                label="Who are the gifts for?"
                hint="This is how we’ll refer to you, like “Aline & Eric” or “Keza”."
                error={err.hosts}
              >
                <Input value={d.hosts} maxLength={80} onChange={(e) => up({ hosts: e.target.value })} />
              </Field>
              <Field
                label="Date"
                optional
                hint={isPast(d.eventDate) ? 'That day has already passed. Is it right?' : undefined}
              >
                <Input type="date" value={d.eventDate} onChange={(e) => up({ eventDate: e.target.value })} />
              </Field>
              <Field
                label="A few words for your guests"
                optional
                hint="What’s happening, and what it would mean to have them part of it."
              >
                <Textarea
                  rows={4}
                  maxLength={1200}
                  value={d.story}
                  onChange={(e) => up({ story: e.target.value })}
                />
              </Field>
            </>
          )}
          {d.step === 2 && (
            <>
              <div className="stack-s">
                {H({ children: 'What would you love?' })}
                <p className="lead">Add gifts, goals or both. You can change everything later.</p>
              </div>
              <div className="kinds" role="group" aria-label="What to add">
                <button type="button" aria-pressed={what === 'gifts'} onClick={() => setWhat('gifts')}>
                  <Gift size={24} />
                  <span>
                    <strong>Gifts</strong>
                    <small>From our shops, from anywhere else, or something only you have found.</small>
                  </span>
                  {d.items.length > 0 && <b>{d.items.length}</b>}
                </button>
                <button type="button" aria-pressed={what === 'goals'} onClick={() => setWhat('goals')}>
                  <Flag size={24} />
                  <span>
                    <strong>Goals</strong>
                    <small>Money towards something else: a flight, tuition, your first sewing machine.</small>
                  </span>
                  {d.goals.length > 0 && <b>{d.goals.length}</b>}
                </button>
              </div>
              {what === 'gifts' ? (
                <Catalogue
                  key={d.occasion}
                  first={FIRST[d.occasion] ?? ''}
                  picked={picked}
                  onPick={toggle}
                  onGoal={() => setWhat('goals')}
                  own={
                    <OwnGifts
                      onAdd={add}
                      mine={own}
                      onEdit={(old, g) => up({ items: d.items.map((x) => (x === old ? toDraft(g) : x)) })}
                      onRemove={(i) => up({ items: d.items.filter((x) => x !== i) })}
                    />
                  }
                />
              ) : (
                <>
                  {d.goals.map((g, i) => (
                    <GoalLine
                      key={i}
                      g={g}
                      onEdit={() => setGoal({ g, at: i })}
                      onRemove={() => up({ goals: d.goals.filter((_, k) => k !== i) })}
                    />
                  ))}
                  {d.goals.length < MAX_GOALS && (
                    <>
                      <h2 style={{ fontSize: 27 }}>
                        {d.goals.length ? 'Add another' : 'What are you hoping to do?'}
                      </h2>
                      <div className="occ-pick is-goals">
                        {GOAL_KINDS.map((k) => (
                          <button
                            key={k.id}
                            type="button"
                            onClick={() => setGoal({ g: newGoal(k.id), at: -1 })}
                          >
                            <Pic src={k.image} />
                            <b>{k.label}</b>
                          </button>
                        ))}
                      </div>
                    </>
                  )}
                </>
              )}
            </>
          )}
          {d.step === 3 && (
            <>
              {H({ children: session?.user ? 'Ready to publish?' : 'Save it and publish' })}
              {session?.user ? (
                <p className="lead">It will be saved to your account, {session.user.name}.</p>
              ) : (
                <div className="stack">
                  <p className="lead">
                    {mode === 'signup'
                      ? 'An account keeps your list safe, so you can come back and change it. It’s free.'
                      : 'Sign in, and this list goes into your account.'}
                  </p>
                  <AuthFields
                    key={mode}
                    id="save-it"
                    mode={mode}
                    onDone={(s) => {
                      if (s.user?.role === 'customer') void publish();
                    }}
                  />
                  <p>
                    <button className="link" onClick={() => setMode(mode === 'signup' ? 'login' : 'signup')}>
                      {mode === 'signup' ? 'I already have an account' : 'I’m new here'}
                    </button>
                  </p>
                </div>
              )}
              <section className="stack">
                <h2 style={{ fontSize: 28 }}>Who can see it?</h2>
                <Choice
                  name="Privacy"
                  value={d.privacy}
                  onValue={(privacy) => up({ privacy })}
                  options={PRIVACY.map((p) => ({ id: p.id, label: p.label, hint: p.hint }))}
                />
                <Toggle
                  checked={d.showOwner}
                  onChange={(showOwner) => up({ showOwner })}
                  label="Show my name as the organiser"
                  hint="Guests see the name on your account, and your photo if you add one. It helps them trust the link."
                />
                {d.items.length > 0 && (
                  <Toggle
                    checked={d.anyAmount}
                    onChange={(anyAmount) => up({ anyAmount })}
                    label="Let guests give any amount and leave the choice to you"
                    hint="You put it towards anything on your list. It isn’t paid out as cash, and what you don’t use goes back."
                  />
                )}
              </section>
              <details className="story">
                <summary>See how it will look</summary>
                <div className="previewing" style={{ marginTop: 14 }}>
                  <Mast
                    r={{
                      occasion: d.occasion,
                      title: d.title,
                      hosts: d.hosts,
                      eventDate: d.eventDate || null,
                      story: d.story,
                      cover: d.cover || `/img/s/${o.cover}.jpg`,
                      coverPos: d.coverPos,
                      avatar: session?.user?.photo,
                      organiser: d.showOwner ? session?.user?.name : null,
                    }}
                  >
                    <p className="muted">
                      {[
                        d.items.length && plural(d.items.length, 'gift'),
                        d.goals.length && plural(d.goals.length, 'goal'),
                      ]
                        .filter(Boolean)
                        .join(' and ') || 'Gifts and goals can be added later'}
                    </p>
                  </Mast>
                </div>
                <p style={{ marginTop: 12 }}>
                  <button className="link" onClick={() => up({ step: 1 })}>
                    Change the photo or words
                  </button>
                </p>
              </details>
              {culprit?.item ? (
                <Note tone="bad" title={`“${culprit.item.name}” needs a look`}>
                  {culprit.why}
                  <span className="row" style={{ marginTop: 12 }}>
                    {culprit.item.source !== 'partner' && (
                      <Button className="btn-s" onClick={() => setFix(culprit.item!)}>
                        Fix it
                      </Button>
                    )}
                    <Button
                      kind="secondary"
                      className="btn-s"
                      onClick={() => {
                        up({ items: d.items.filter((x) => x !== culprit.item) });
                        a.clear();
                      }}
                    >
                      Leave it out
                    </Button>
                  </span>
                </Note>
              ) : (
                <FormError error={a.error} />
              )}
            </>
          )}
        </div>
      </div>
      {d.step > 0 && (
        <div className="wiz-foot">
          <div className="wrap">
            <Button kind="quiet" onClick={() => up({ step: d.step - 1 })}>
              <ArrowLeft size={18} />
              Back
            </Button>
            {d.step === 2 && count > 0 && (
              <button className="link" onClick={() => setBasket(true)}>
                {[
                  d.items.length > 0 && plural(d.items.length, 'gift'),
                  d.goals.length > 0 && plural(d.goals.length, 'goal'),
                ]
                  .filter(Boolean)
                  .join(', ')}
              </button>
            )}
            {d.step < 3 ? (
              <Button key="next" kind={d.step === 2 && !count ? 'quiet' : 'primary'} onClick={next}>
                {d.step === 2 && !count ? 'Skip for now' : 'Continue'}
              </Button>
            ) : session?.user ? (
              <Button busy={a.busy} onClick={publish}>
                Publish my registry
              </Button>
            ) : (
              <Button key="publish" type="submit" form="save-it" busy={a.busy}>
                Publish my registry
              </Button>
            )}
          </div>
        </div>
      )}
      {basket && (
        <Sheet
          title="Your list so far"
          onClose={() => setBasket(false)}
          foot={<strong style={{ marginRight: 'auto' }}>{rwf(total)} in total</strong>}
        >
          {d.items.map((i) => (
            <div className="own-row" key={i.productId ?? i.url! + i.name}>
              <Pic src={i.image} pos={i.imagePos} />
              <div>
                <strong>{i.name}</strong>
                <p className="muted small">
                  {i.price ? rwf(i.price * (i.qty ?? 1)) : 'Price not known'}
                  {i.seller && `, ${i.seller}`}
                </p>
              </div>
              <button
                className="icon-btn"
                aria-label={`Remove ${i.name}`}
                onClick={() => up({ items: d.items.filter((x) => x !== i) })}
              >
                <Trash2 size={18} />
              </button>
            </div>
          ))}
          {d.goals.map((g, i) => (
            <GoalLine key={i} g={g} onRemove={() => up({ goals: d.goals.filter((_, k) => k !== i) })} />
          ))}
          {!count && <p className="muted">Nothing here yet.</p>}
        </Sheet>
      )}
      {fix && (
        <GiftForm
          edit
          start={fromDraft(fix)}
          onClose={() => setFix(null)}
          onSave={async (g) => {
            up({ items: d.items.map((x) => (x === fix ? toDraft(g) : x)) });
            a.clear();
          }}
        />
      )}
      {goal && (
        <GoalForm
          chosen
          start={goal.g}
          signedIn={!!session?.user}
          onClose={() => setGoal(null)}
          onSave={async (g) =>
            up({ goals: goal.at < 0 ? [...d.goals, g] : d.goals.map((y, k) => (k === goal.at ? g : y)) })
          }
        />
      )}
    </>
  );
}
