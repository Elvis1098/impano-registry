import { ArrowLeft, Check, Landmark, RefreshCw } from 'lucide-react';
import { useEffect } from 'react';
import { Link, useParams } from 'react-router';
import { goalKind, rwf } from '../../shared/domain';
import { useLoad } from '../lib/api';
import { ago, people } from '../lib/format';
import { host } from '../lib/api';
import { type Goal, GoalProgress, When, goalClosed } from '../ui/goals';
import { Failed, Note, Pic, ShareButtons, Skeleton, btn } from '../ui/index';
import { CodeGate } from './Registry';
export interface GoalFull {
  goal: Goal;
  updates: { id: string; kind: 'note' | 'change'; body: string; at: string }[];
  registry: { slug: string; title: string; hosts: string; status: string; privacy: string; avatar: string };
  mine: boolean;
  id?: string;
  wishes: { name: string | null; message: string; at: string }[];
}
export const goalUrl = (slug: string, id: string) => host.shareUrl(`/r/${slug}/goal/${id}`);
export default function GoalPage() {
  const { slug = '', goal = '' } = useParams(),
    l = useLoad<GoalFull>(`/r/${slug}/goals/${goal}`),
    d = l.data;
  useEffect(() => {
    if (d) document.title = `${d.goal.title}: ${d.registry.title}`;
  }, [d]);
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
  if (!d)
    return (
      <div className="wrap page">
        <Skeleton n={3} kind="row" />
      </div>
    );
  const g = d.goal,
    r = d.registry,
    open = g.state === 'open' && r.status === 'active',
    payee = goalKind(g.kind).payee.toLowerCase();
  return (
    <>
      {d.mine && (
        <div style={{ background: 'var(--ink)', color: '#fff' }}>
          <div className="wrap row between" style={{ paddingBlock: 9 }}>
            <span>
              {g.visibility === 'private'
                ? 'Only people you send this link to can see it.'
                : 'This is what your guests see.'}
            </span>
            <Link className="link" to={`/me/r/${d.id}?tab=goals`}>
              Manage goal
            </Link>
          </div>
        </div>
      )}
      <div className="wrap page">
        <Link
          className="link row"
          style={{ width: 'max-content', gap: 6, marginBottom: 22, maxWidth: '100%' }}
          to={`/r/${slug}`}
        >
          <ArrowLeft size={17} />
          {r.title}
        </Link>
        <div className="goal-page">
          <div className="goal-pic">
            <Pic src={g.image} pos={g.imagePos} eager />
          </div>
          <aside className="goal-side stack">
            <p style={{ fontWeight: 600 }}>
              {goalKind(g.kind).label}, for {r.hosts}
            </p>
            <h1>{g.title}</h1>
            <GoalProgress g={g} tall />
            <When g={g} />
            {g.givers > 0 && (
              <p className="meta">
                {people(g.givers)} {g.givers === 1 ? 'has' : 'have'} given so far
              </p>
            )}
            {g.held > 0 && open && (
              <p className="muted small">{rwf(g.held)} more is being paid by someone right now.</p>
            )}
            {open ? (
              <Link className={btn('primary', 'btn-block')} to={`/r/${slug}/give/${g.id}`}>
                Help make it happen
              </Link>
            ) : (
              <Note
                tone={['reached', 'used'].includes(g.state) ? 'good' : 'info'}
                title={goalClosed(g) || `${r.hosts} isn’t taking gifts now.`}
              >
                You can still look at the rest of the registry.
              </Note>
            )}
            <ShareButtons
              compact
              text={`${r.hosts}: ${g.title}. ${g.raised < g.target && g.raised ? `We’re ${rwf(g.target - g.raised)} away. ` : ''}Any amount helps.`}
              url={goalUrl(slug, g.id)}
            />
          </aside>
          <div className="stack-l">
            {g.why && <p className="prose goal-why">{g.why}</p>}
            {!!d.updates.length && (
              <section>
                <h2 className="sub">News from {r.hosts}</h2>
                <ul className="news">
                  {d.updates.map((u) => (
                    <li key={u.id} className={u.kind === 'note' ? 'is-note' : ''}>
                      <p>
                        {u.body}
                        {u.kind === 'change' && !/[.!?]$/.test(u.body) && '.'}
                      </p>
                      <small>{ago(u.at)}</small>
                    </li>
                  ))}
                </ul>
              </section>
            )}
            <section>
              <h2 className="sub">What happens to your money</h2>
              <ul className="ticks">
                <li>
                  <Landmark size={19} />
                  <span>
                    When it’s time, we pay the{' '}
                    {payee === 'who should be paid' ? 'person or company who is owed' : payee}. {r.hosts}{' '}
                    can’t take it out as cash.
                  </span>
                </li>
                <li>
                  <RefreshCw size={19} />
                  <span>
                    You choose whether it may help with something else on this registry if plans change. If
                    you say no, they have to ask you first.
                  </span>
                </li>
                <li>
                  <Check size={19} />
                  <span>
                    Your receipt shows where your money is, from the day you give to the day it’s used.
                  </span>
                </li>
              </ul>
            </section>
            {!!d.wishes.length && (
              <section>
                <h2 className="sub">Messages</h2>
                <ul className="wishes" style={{ columns: 1 }}>
                  {d.wishes.map((w, i) => (
                    <li key={i}>
                      <blockquote>{w.message}</blockquote>
                      <p>{w.name ?? 'Someone who’d rather not say'}</p>
                    </li>
                  ))}
                </ul>
              </section>
            )}
          </div>
        </div>
      </div>
    </>
  );
}
