/**
 * Personal goals: money towards something a shop can't deliver. They live beside gifts but never become orders.
 * A goal of kind 'gift' is the pot behind a gift no partner shop sells (registry_items.goal_id). It's shown as that gift, never as a goal.
 */
import { MAX_GOALS, MIN_GOAL_CONTRIBUTION, goalKind, rwf } from '../../shared/domain';
import { AppError, type Env, type Row, conflict, iso, notFound, rid } from '../core/env';
import { LIVE, carve, release, settleContribution } from './allocations';
import { decideBy } from './deadline';
import { post } from './ledger';
import { notify, notifyAdmins, tell } from './notify';

export interface GoalView {
  id: string;
  kind: string;
  title: string;
  why: string;
  target: number;
  deadline: string | null;
  image: string;
  imagePos: string;
  visibility: 'public' | 'private';
  /** open: collecting. reached: target met. ended: deadline passed. closed: the owner stopped it. used: everything raised has been paid out. */
  state: 'open' | 'reached' | 'ended' | 'closed' | 'used';
  raised: number;
  held: number;
  remaining: number;
  spent: number;
  givers: number;
  /** What the owner said they'd pay a seller themselves, when a gift is bought before its price is covered. */
  topped: number;
  /** The day money for an unfinished gift goes back, if nothing has been decided. Goals have their own deadline instead. */
  decideBy: string | null;
}
const isGift = (g: { kind?: string }) => g.kind === 'gift',
  noun = (g: { kind?: string }) => (isGift(g) ? 'gift' : 'goal'),
  tab = (g: { kind?: string }) => (isGift(g) ? 'gifts' : 'goals');
const n1 = (e: Env, sql: string, ...p: any[]) => e.db.get<{ n: number }>(sql, ...p)!.n;
/** The last day counts in full, in Kigali (UTC+2). */
export const pastDeadline = (e: Env, d: string | null) =>
  !!d && new Date(`${d}T21:59:59Z`).getTime() < e.clock.now();
function view(e: Env, g: Row): GoalView {
  const raised = n1(
      e,
      `SELECT coalesce(sum(amount),0) n FROM allocations WHERE goal_id=? AND status IN ${LIVE}`,
      g.id,
    ),
    spent = n1(
      e,
      "SELECT coalesce(sum(amount),0) n FROM allocations WHERE goal_id=? AND status='spent'",
      g.id,
    );
  const held = n1(
    e,
    "SELECT coalesce(sum(amount),0) n FROM contributions WHERE goal_id=? AND status='pending'",
    g.id,
  );
  // Someone buying the gift themselves means nobody else should pay towards it.
  const claimed =
    isGift(g) &&
    !!e.db.get(
      "SELECT 1 FROM external_claims c JOIN registry_items i ON i.id=c.item_id WHERE i.goal_id=? AND c.status<>'released'",
      g.id,
    );
  const state =
    spent > 0 && spent === raised && (!isGift(g) || spent + g.topped >= g.target)
      ? 'used'
      : raised >= g.target
        ? 'reached'
        : g.status === 'closed' || claimed
          ? 'closed'
          : pastDeadline(e, g.deadline)
            ? 'ended'
            : 'open';
  return {
    id: g.id,
    kind: g.kind,
    title: g.title,
    why: g.why,
    target: g.target,
    deadline: g.deadline,
    image: g.image,
    imagePos: g.image_pos,
    visibility: g.visibility,
    state,
    raised,
    held,
    remaining: Math.max(0, g.target - raised - held),
    spent,
    topped: g.topped,
    decideBy: isGift(g) && raised < g.target && !g.topped ? decideBy(e, 'goal', g.id) : null,
    givers: n1(
      e,
      `SELECT count(DISTINCT contribution_id) n FROM allocations WHERE goal_id=? AND status IN ${LIVE}`,
      g.id,
    ),
  };
}
const row = (e: Env, regId: string, id: string) => {
  const g = e.db.get("SELECT * FROM goals WHERE id=? AND registry_id=? AND status<>'removed'", id, regId);
  if (!g) throw notFound('That goal');
  return g;
};
export const goalView = (e: Env, regId: string, id: string) => view(e, row(e, regId, id));
export const listGoals = (e: Env, regId: string, all: boolean) =>
  e.db
    .all(
      `SELECT * FROM goals WHERE registry_id=? AND status<>'removed' AND kind<>'gift' ${all ? '' : "AND visibility='public'"} ORDER BY created_at, rowid`,
      regId,
    )
    .map((g) => view(e, g));
export const goalUpdates = (e: Env, id: string) =>
  e.db.all(
    'SELECT id, kind, body, created_at at FROM goal_updates WHERE goal_id=? ORDER BY created_at DESC, rowid DESC',
    id,
  );
/** Adds what only the owner needs: what may be spent, and requests in progress. */
export const ownerGoals = (e: Env, regId: string) => listGoals(e, regId, true).map((g) => forOwner(e, g));
export const giftPot = (e: Env, regId: string, id: string) => forOwner(e, goalView(e, regId, id));
function forOwner(e: Env, g: GoalView) {
  return {
    ...g,
    updates: goalUpdates(e, g.id),
    payouts: e.db.all(
      'SELECT id,amount,payee,purpose,evidence,status,reference,note,created_at at,paid_at paidAt FROM goal_payouts WHERE goal_id=? ORDER BY created_at DESC',
      g.id,
    ),
    available: usable(e, g.id).reduce((n, a) => n + a.amount, 0),
  };
}

export interface GoalInput {
  kind: string;
  title: string;
  why: string;
  target: number;
  deadline: string;
  image: string;
  imagePos: string;
  visibility: 'public' | 'private';
}
export function addGoal(e: Env, regId: string, g: GoalInput) {
  if (
    n1(e, "SELECT count(*) n FROM goals WHERE registry_id=? AND status<>'removed' AND kind<>'gift'", regId) >=
    MAX_GOALS
  )
    throw conflict(`A registry can hold up to ${MAX_GOALS} goals. A shorter list is easier to give to.`);
  if (pastDeadline(e, g.deadline || null))
    throw new AppError(422, 'invalid', 'Please check the highlighted fields.', {
      deadline: 'Choose a date that hasn’t passed.',
    });
  const id = `gl_${rid()}`;
  e.db.run(
    'INSERT INTO goals (id,registry_id,kind,title,why,target,deadline,image,image_pos,visibility,created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?)',
    id,
    regId,
    g.kind,
    g.title,
    g.why,
    g.target,
    g.deadline || null,
    g.image || goalKind(g.kind).image,
    g.imagePos,
    g.visibility,
    iso(e),
  );
  return id;
}
/** Opens, updates or closes the pot behind a gift that guests would otherwise buy themselves. Returns its id, if it has one. */
export function syncPot(
  e: Env,
  regId: string,
  i: { goalId: string | null; name: string; image: string; imagePos: string; total: number; on: boolean },
): string | null {
  if (!i.goalId) {
    if (!i.on) return null;
    const id = `gl_${rid()}`;
    e.db.run(
      "INSERT INTO goals (id,registry_id,kind,title,target,image,image_pos,created_at) VALUES (?,?,'gift',?,?,?,?,?)",
      id,
      regId,
      i.name,
      i.total,
      i.image,
      i.imagePos,
      iso(e),
    );
    return id;
  }
  const busy = (({ raised, held }) => raised + held > 0)(goalView(e, regId, i.goalId));
  editGoal(e, regId, i.goalId, {
    title: i.name,
    image: i.image,
    imagePos: i.imagePos,
    ...(i.total ? { target: i.total } : {}),
    ...(busy ? {} : { status: i.on ? ('active' as const) : ('closed' as const) }),
  });
  return i.goalId;
}
/** Whether anyone has been asked, and hasn't answered, about moving money to this. */
export const beingAskedAbout = (e: Env, id: string) =>
  !!e.db.get("SELECT 1 FROM reallocations WHERE status='asking' AND to_id=?", id);
/** Everyone whose money is in this goal now. */
const people = (e: Env, id: string) =>
  e.db
    .all<{ id: string }>(
      "SELECT DISTINCT contribution_id id FROM allocations WHERE goal_id=? AND status='active'",
      id,
    )
    .map((x) => x.id);
export function announce(e: Env, g: Row, kind: 'note' | 'change', body: string) {
  e.db.run('INSERT INTO goal_updates VALUES (?,?,?,?,?)', `gu_${rid()}`, g.id, kind, body, iso(e));
  for (const c of people(e, g.id))
    tell(e, c, kind === 'note' ? `News about ${g.title}` : `${g.title} has changed`, body);
}
/**
 * Once someone has given, what a goal is for is fixed: changing the title would redirect their money without asking.
 * A different purpose needs a new goal, and moving money to it goes through the same consent as any other move.
 */
export function editGoal(
  e: Env,
  regId: string,
  id: string,
  b: Partial<GoalInput> & { status?: 'active' | 'closed' },
) {
  e.db.tx(() => {
    const g = row(e, regId, id),
      v = view(e, g),
      busy = v.raised + v.held > 0,
      set: Row = {};
    // Someone deciding whether their money may come here was told this name, so it has to still be this when they answer.
    if (b.title !== undefined && b.title !== g.title && !busy && beingAskedAbout(e, id))
      throw new AppError(
        422,
        'fixed',
        'You’ve asked people to move their money to this, so its name can’t change until they’ve answered. You can withdraw the question first.',
        { title: 'Fixed while people are deciding.', name: 'Fixed while people are deciding.' },
      );
    if (
      busy &&
      ((b.title !== undefined && b.title !== g.title) || (b.kind !== undefined && b.kind !== g.kind))
    )
      throw new AppError(
        422,
        'fixed',
        'People have already given towards this, so what it’s for can’t change. Add a new goal and move the money instead.',
        {
          title: 'Fixed, because people have already given towards it.',
          name: 'Fixed, because people have already given towards it.',
        },
      );
    if (busy && b.visibility === 'private' && g.visibility === 'public')
      throw conflict('People have already given towards this, so it stays where they can find it.');
    if (b.target !== undefined && b.target !== g.target) {
      if (b.target < v.raised + v.held)
        throw new AppError(422, 'invalid', 'Please check the highlighted fields.', {
          [isGift(g) ? 'price' : 'target']: `${rwf(v.raised + v.held)} has already been given.`,
        });
      if (v.spent) throw conflict('Some of this money has already been used, so the target is fixed.');
      set.target = b.target;
      if (busy)
        announce(
          e,
          g,
          'change',
          `The ${isGift(g) ? 'price' : 'target'} changed from ${rwf(g.target)} to ${rwf(b.target)}`,
        );
      if (b.target > v.raised) set.reached_at = null;
    }
    if (b.deadline !== undefined && (b.deadline || null) !== g.deadline) {
      if (pastDeadline(e, b.deadline || null))
        throw new AppError(422, 'invalid', 'Please check the highlighted fields.', {
          deadline: 'Choose a date that hasn’t passed.',
        });
      set.deadline = b.deadline || null;
      if (busy)
        announce(
          e,
          g,
          'change',
          b.deadline
            ? `The date is now ${b.deadline.split('-').reverse().join('/')}`
            : 'There’s no longer a deadline',
        );
    }
    for (const [k, col] of [
      ['title', 'title'],
      ['kind', 'kind'],
      ['why', 'why'],
      ['visibility', 'visibility'],
      ['imagePos', 'image_pos'],
      ['status', 'status'],
    ] as const)
      if (b[k] !== undefined) set[col] = b[k];
    if (b.image !== undefined) set.image = b.image || (isGift(g) ? '' : goalKind(b.kind ?? g.kind).image);
    const k = Object.keys(set);
    if (k.length)
      e.db.run(
        `UPDATE goals SET ${k.map((x) => `${x}=?`).join(',')} WHERE id=?`,
        ...k.map((x) => set[x]),
        id,
      );
    if (set.target) goalReached(e, id);
  });
  return goalView(e, regId, id);
}
export function postUpdate(e: Env, regId: string, id: string, body: string) {
  e.db.tx(() => announce(e, row(e, regId, id), 'note', body));
}
export function removeGoal(e: Env, regId: string, id: string, how: 'refund' | 'keep' | '') {
  e.db.tx(() => {
    const g = row(e, regId, id),
      v = view(e, g);
    if (v.held) throw conflict('Someone is paying towards this right now. Try again in a few minutes.');
    if (v.spent)
      throw conflict(
        'Some of this money has been used, so this stays as a record. You can stop collecting instead.',
      );
    if (e.db.get("SELECT 1 FROM goal_payouts WHERE goal_id=? AND status IN ('requested','approved')", id))
      throw conflict('A payment for this is being arranged. Wait for it to finish first.');
    if (v.raised && !how) throw conflict('People have already given towards this.', 'has_money');
    for (const a of e.db.all("SELECT * FROM allocations WHERE goal_id=? AND status='active'", id))
      release(e, a, `The ${noun(g)} “${g.title}” was removed`, how === 'keep');
    e.db.run("UPDATE goals SET status='removed' WHERE id=?", id);
  });
}
/** Throws unless this amount can be given now. Returns the amount to charge. */
export function checkGoalGift(e: Env, regId: string, id: string, amount?: number) {
  const g = goalView(e, regId, id),
    min = Math.min(MIN_GOAL_CONTRIBUTION, g.remaining);
  if (g.state === 'reached' || g.state === 'used')
    throw conflict(
      isGift(g)
        ? 'Someone has just given the last part of this. Thank you all the same!'
        : 'This goal has just been reached. Thank you all the same!',
      'gone',
    );
  if (g.state !== 'open')
    throw conflict(
      isGift(g)
        ? 'Nobody can add to this one any more. Someone may be buying it themselves.'
        : 'This goal isn’t collecting any more.',
      'gone',
    );
  if (!g.remaining)
    throw conflict(
      'Another guest is paying the last part right now. If they don’t finish, it opens up again within 15 minutes.',
      'held',
    );
  if (!amount)
    throw new AppError(422, 'invalid', 'Please check the highlighted fields.', {
      amount: 'Enter an amount.',
    });
  if (amount > g.remaining)
    throw new AppError(422, 'too_much', `Only ${rwf(g.remaining)} is still needed.`, {
      amount: `Only ${rwf(g.remaining)} is still needed.`,
    });
  if (amount < min)
    throw new AppError(422, 'too_little', `The smallest contribution is ${rwf(min)}.`, {
      amount: `The smallest contribution is ${rwf(min)}.`,
    });
  return g;
}
/** Marks the moment a target is met and tells everyone once. Reaching it doesn't pay anybody. */
export function goalReached(e: Env, id: string) {
  const g = e.db.get('SELECT * FROM goals WHERE id=?', id)!,
    v = view(e, g);
  if (v.raised < g.target || g.reached_at) return;
  e.db.run('UPDATE goals SET reached_at=? WHERE id=?', iso(e), id);
  const owner = e.db.get('SELECT owner_id FROM registries WHERE id=?', g.registry_id)!.owner_id;
  notify(
    e,
    owner,
    isGift(g) ? `${g.title}: the money is all there` : `${g.title}: you’ve reached it`,
    `${rwf(v.raised)} is there. Tell us ${isGift(g) ? 'which shop or seller to pay' : 'who should be paid'}.`,
    `/me/r/${g.registry_id}?tab=${tab(g)}`,
  );
  for (const c of people(e, id))
    tell(
      e,
      c,
      isGift(g) ? `${g.title} is fully funded` : `${g.title} has reached its target`,
      'Your gift helped get it there. We’ll show you here when the money is used.',
    );
}

// ---- using the money --------------------------------------------------------
/** Active money in a goal that isn't already promised to a payee, restricted money first so that the flexible part stays free to move. */
const usable = (e: Env, id: string) =>
  e.db.all(
    "SELECT a.* FROM allocations a JOIN contributions c ON c.id=a.contribution_id WHERE a.goal_id=? AND a.status='active' AND a.payout_id IS NULL ORDER BY c.preference DESC, c.confirmed_at, a.created_at, a.id",
    id,
  );
/**
 * The owner names who should be paid (an airline, a school, a supplier) and what for. Money is never sent to the owner as cash:
 * that would need a licensed provider's payout product and its identity checks, and it isn't what givers were told.
 */
export function requestPayout(
  e: Env,
  reg: Row,
  goalId: string,
  b: { amount: number; payee: string; purpose: string; evidence: string; topUp?: boolean },
) {
  return e.db.tx(() => {
    const g = goalView(e, reg.id, goalId),
      free = usable(e, goalId),
      most = free.reduce((n, a) => n + a.amount, 0);
    if (g.state === 'open')
      throw conflict(
        'This is still collecting. When it’s all there, or you stop collecting, you can use the money.',
      );
    if (g.held) throw conflict('Someone is paying towards this right now. Try again in a few minutes.');
    // Givers were told their money waits until the price is covered. Buying it sooner needs the owner to say where the rest comes from.
    const short = isGift(g) ? g.target - g.raised : 0;
    if (short > 0 && !g.topped) {
      // Whatever people gave has to be used in this payment: anything left behind would have no price to wait for and no refund date.
      if (b.topUp && b.amount !== most)
        throw new AppError(
          422,
          'use_all',
          `Use all of the ${rwf(most)} people gave, and pay only what’s missing yourself.`,
          { amount: `This has to be ${rwf(most)}, so that nobody’s gift is left over.` },
        );
      if (!b.topUp)
        throw new AppError(
          422,
          'short',
          `${rwf(short)} is still missing. If the price has dropped, change it on the gift. If you’ll pay the rest yourself, tick the box to say so.`,
          { topUp: `The price is ${rwf(g.target)} and ${rwf(g.raised)} is there.` },
        );
      e.db.run('UPDATE goals SET topped=? WHERE id=?', short, goalId);
      announce(
        e,
        e.db.get('SELECT * FROM goals WHERE id=?', goalId)!,
        'change',
        `${reg.hosts} will pay the last ${rwf(short)}, so the gift can be bought now`,
      );
    }
    if (b.amount > most)
      throw new AppError(422, 'too_much', `${rwf(most)} is available.`, {
        amount: `${rwf(most)} is available.`,
      });
    const id = `gp_${rid()}`;
    let left = b.amount;
    e.db.run(
      "INSERT INTO goal_payouts (id,goal_id,registry_id,amount,payee,purpose,evidence,status,created_at) VALUES (?,?,?,?,?,?,?,'requested',?)",
      id,
      goalId,
      reg.id,
      b.amount,
      b.payee,
      b.purpose,
      b.evidence,
      iso(e),
    );
    for (const a of free) {
      if (!left) break;
      const part = carve(e, a, Math.min(left, a.amount));
      e.db.run('UPDATE allocations SET payout_id=? WHERE id=?', id, part.id);
      left -= part.amount;
    }
    notifyAdmins(
      e,
      `Payment to arrange: ${rwf(b.amount)}`,
      `${b.payee}, for ${g.title}`,
      '/admin/goal-payments',
    );
    return id;
  });
}
export function decidePayout(e: Env, id: string, step: 'approve' | 'decline' | 'paid', text: string) {
  return e.db.tx(() => {
    const p = e.db.get(
      'SELECT p.*, g.title, g.kind, r.owner_id FROM goal_payouts p JOIN goals g ON g.id=p.goal_id JOIN registries r ON r.id=p.registry_id WHERE p.id=?',
      id,
    );
    if (!p) throw notFound('That payment');
    const href = `/me/r/${p.registry_id}?tab=${tab(p)}`,
      need = (...s: string[]) => {
        if (!s.includes(p.status))
          throw conflict('This payment has already moved on. Refresh to see where it is.');
      };
    if (step === 'approve') {
      need('requested');
      e.db.run("UPDATE goal_payouts SET status='approved', decided_at=? WHERE id=?", iso(e), id);
      notify(e, p.owner_id, `Payment to ${p.payee} approved`, `${rwf(p.amount)} for ${p.title}`, href);
    }
    if (step === 'decline') {
      need('requested', 'approved');
      if (!text) throw conflict('Give a reason. The registry owner will see it.');
      e.db.run(
        "UPDATE goal_payouts SET status='declined', note=?, decided_at=? WHERE id=?",
        text,
        iso(e),
        id,
      );
      e.db.run('UPDATE allocations SET payout_id=NULL WHERE payout_id=?', id);
      if (!e.db.get("SELECT 1 FROM goal_payouts WHERE goal_id=? AND status<>'declined'", p.goal_id))
        e.db.run('UPDATE goals SET topped=0 WHERE id=?', p.goal_id);
      notify(e, p.owner_id, `Payment to ${p.payee} wasn’t approved`, text, href);
    }
    if (step === 'paid') {
      need('approved');
      if (!text) throw conflict('Enter the transfer reference.');
      e.db.run("UPDATE goal_payouts SET status='paid', reference=?, paid_at=? WHERE id=?", text, iso(e), id);
      post(e, id, [
        { account: 'goal_funds', debit: p.amount },
        { account: 'provider', credit: p.amount },
      ]);
      const parts = e.db.all("SELECT * FROM allocations WHERE payout_id=? AND status='active'", id);
      e.db.run(
        "UPDATE allocations SET status='spent', ended_at=? WHERE payout_id=? AND status='active'",
        iso(e),
        id,
      );
      e.db.run(
        'INSERT INTO goal_updates VALUES (?,?,?,?,?)',
        `gu_${rid()}`,
        p.goal_id,
        'change',
        `${rwf(p.amount)} was paid to ${p.payee}`,
        iso(e),
      );
      for (const c of new Set(parts.map((a) => a.contribution_id as string))) {
        settleContribution(e, c);
        tell(e, c, `Your gift has been used for ${p.title}`, `${p.payee} was paid for ${p.purpose}.`);
      }
      notify(
        e,
        p.owner_id,
        `${p.payee} has been paid`,
        `${rwf(p.amount)} for ${p.title}. Now’s a good time to say thank you.`,
        `/me/r/${p.registry_id}?tab=thanks`,
      );
    }
    return p;
  });
}
