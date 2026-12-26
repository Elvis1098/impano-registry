import { ArrowDown, Check, ExternalLink, HandHeart, Lock, Store, Truck } from 'lucide-react';
import { type CSSProperties, type FormEvent, type ReactNode, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { MIN_CONTRIBUTION, ORDER_STATUS, type OrderStatus, occasion, rwf } from '../../shared/domain';
import { api, registryCode, useAction, useLoad } from '../lib/api';
import { countdown, inline, longDate, percent, plural, stop } from '../lib/format';
import { receipts, useGiven } from '../lib/given';
import { useSession } from '../lib/session';
import { registryUrl, whatsapp } from '../lib/share';
import { type Giveable, HowMuch, type Way, dueFor, startWay } from '../ui/amount';
import { type Goal, GoalCard } from '../ui/goals';
import { Avatar } from '../ui/photo';
import { Button, Choice, Empty, Failed, Field, FormError, Input, Note, Pic, Raised, ShareButtons, Sheet, Skeleton, Textarea, Toggle, WhatsAppIcon, btn, useToast } from '../ui/index';
export interface GuestItem { id: string; name: string; image: string; imagePos: string; source: 'partner' | 'external' | 'custom'; pot: { state: 'open' | 'reached' | 'ended' | 'closed' | 'used' } | null; seller: string; url: string | null; category: string | null; price: number; qty: number; total: number; priority: string; note: string; group: boolean; state: 'available' | 'funding' | 'reserved' | 'unavailable' | 'gifted' | 'claimed'; share: number; given: number; raised: number; held: number; remaining: number; left: number; gifted: number; givers: number; orderStatus: string | null; deliveryNote: string; description: string }
export interface GuestRegistry { slug: string; id?: string; mine: boolean; occasion: string; title: string; hosts: string; story: string; eventDate: string | null; cover: string; coverPos: string; avatar: string; status: string; shortfall: string; privacy: string; items: GuestItem[]; goals: Goal[]; givers: number; wishes: { name: string | null; message: string; at: string }[] }
const GROUND: Record<string, string> = { wedding: '#eadfd3', birthday: '#ecd3c8', baby: '#d8dccf', home: '#e0bfb0', graduation: '#e6dccb', anniversary: '#eadfd3', milestone: '#efdccb', festive: '#e0bfb0' };
export const giveable = (i: GuestItem): Giveable => ({ goal: i.source !== 'partner', parts: i.group, several: i.source === 'partner' && i.qty > 1, price: i.source === 'partner' ? i.price : i.total, left: i.left, given: i.raised + i.held, remaining: i.remaining, min: Math.min(MIN_CONTRIBUTION, i.remaining) });
export const isDone = (i: GuestItem) => i.state === 'gifted' || i.state === 'claimed';
const shareText = (r: GuestRegistry) => `${r.title}: here’s the gift registry.`;

export function CodeGate({ slug, message, onOpen, wrong }: { slug: string; message: string; onOpen: () => void; wrong: boolean }) {
  const [v, set] = useState('');
  return <div className="wrap narrow page"><form className="stack" onSubmit={(e) => { e.preventDefault(); registryCode.set(slug, v.trim().toUpperCase()); onOpen(); }}><Lock size={34} /><h1 style={{ fontSize: 42 }}>This one’s private</h1><p className="lead">{wrong ? 'Enter the code from the message you were sent.' : `${message} Enter the code they sent you.`}</p><Field label="Access code" error={wrong ? message : undefined}><Input value={v} onChange={(e) => set(e.target.value)} autoCapitalize="characters" autoComplete="off" required style={{ letterSpacing: '.12em', textTransform: 'uppercase' }} /></Field><p><Button type="submit">Open the registry</Button></p></form></div>;
}
/** The top of a registry. Also shown while creating one, so what's previewed is what's published. */
export function Mast({ r, children }: { r: { occasion: string; title: string; hosts: string; eventDate: string | null; story: string; cover: string; coverPos: string; avatar?: string }; children?: ReactNode }) {
  const o = occasion(r.occasion), left = r.eventDate && countdown(r.eventDate), named = r.hosts && !r.title.toLowerCase().includes(r.hosts.toLowerCase());
  return <header className="mast" style={{ '--mast': GROUND[r.occasion] ?? '#eadfd3' } as CSSProperties}><div className="mast-in"><div className="mast-text"><p className="mast-who">{r.avatar && <Avatar photo={r.avatar} name={r.hosts} size={44} />}<span>{o.id === 'other' ? 'Gift registry' : `${o.label} registry`}{named && <> from <strong>{r.hosts}</strong></>}</span></p><h1>{r.title}</h1>
    {r.eventDate && <p className="when">{longDate(r.eventDate)}{left && <span>, {left.toLowerCase()}</span>}</p>}{r.story && <p className="prose">{r.story}</p>}{children}</div><div className="cover"><Pic src={r.cover} pos={r.coverPos} eager /></div></div></header>;
}
/** Someone who gave here may have a question waiting, and might not have seen the message. */
function Waiting({ slug }: { slug: string }) {
  const { session } = useSession(), { list } = useGiven(!!session?.user), q = list?.find((g) => g.slug === slug && g.question); if (!q) return null;
  return <div className="wrap" style={{ paddingTop: 22 }}><Note tone="warn" title={`${q.hosts} would like to ask you about your gift`} action={<Link className={btn('secondary', 'btn-s')} to={`/receipt/${q.token}`}>See the question</Link>}>Nothing changes unless you agree.</Note></div>;
}
const goTo = (id: string) => { const el = document.getElementById(id); el?.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }); el?.focus({ preventScroll: true }); };
const canTake = (i: GuestItem) => i.state === 'available' || i.state === 'funding';
export default function RegistryPage() {
  const { slug = '', gift } = useParams(), { session } = useSession(), l = useLoad<GuestRegistry>(`/r/${slug}`), nav = useNavigate(), r = l.data;
  const [only, setOnly] = useState('all'), [allWishes, setAllWishes] = useState(false);
  useEffect(() => { if (!r || r.mine) return; const k = `seen:${slug}`; try { if (sessionStorage.getItem(k)) return; sessionStorage.setItem(k, '1'); } catch { /* count it anyway */ } void api(`/r/${slug}/seen`, {}).catch(() => {}); }, [!!r, slug]);
  // Someone else may be giving at the same time, so refresh when the guest comes back to the tab.
  useEffect(() => { const f = () => { if (document.visibilityState === 'visible') void l.reload(); }; document.addEventListener('visibilitychange', f); return () => document.removeEventListener('visibilitychange', f); }, [l.reload]);
  useEffect(() => { if (r) document.title = `${r.title}: gift registry`; }, [r]);
  const items = r?.items ?? [], goals = r?.goals ?? [], done = items.filter(isDone), left = items.filter((i) => !isDone(i)), started = left.filter((i) => i.state === 'funding');
  const filters = useMemo(() => [
    { id: 'all', label: 'Everything', f: () => true }, { id: 'small', label: 'Under 50,000 RWF', f: (i: GuestItem) => i.price > 0 && i.price < 50000 }, { id: 'started', label: 'Already started', f: (i: GuestItem) => i.state === 'funding' }, { id: 'most', label: 'Most wanted', f: (i: GuestItem) => i.priority === 'most' },
  ].map((x) => ({ ...x, n: left.filter(x.f).length })).filter((x) => x.id === 'all' || (x.n > 0 && x.n < left.length)), [items]);
  if (l.error?.code === 'code_required' || l.error?.code === 'wrong_code') return <CodeGate slug={slug} message={l.error.message} wrong={l.error.code === 'wrong_code'} onOpen={() => void l.reload()} />;
  if (l.error) return <Failed error={l.error} retry={l.reload} />;
  if (!r) return <div className="wrap page"><Skeleton /></div>;
  const active = r.status === 'active', open = gift ? items.find((i) => i.id === gift) : undefined, url = registryUrl(slug), shared = () => void api(`/r/${slug}/shared`, {}).catch(() => {});
  const all = only === 'all' || !filters.some((f) => f.id === only), shown = all ? left : left.filter(filters.find((f) => f.id === only)!.f);
  // One gift leads: the one friends are closest to finishing, since that's where a little more does the most.
  const near = (i: GuestItem) => i.raised / i.share, group = [...shown].filter((i) => i.group && canTake(i)), lead = all && left.length > 3 ? [...group].filter((i) => i.raised > 0).sort((a, b) => near(b) - near(a) || b.price - a.price)[0] ?? group.find((i) => i.priority === 'most') : undefined;
  const pair = lead && left.length > 6 ? shown.filter((i) => i !== lead && canTake(i)).sort((a, b) => Number(b.priority === 'most') - Number(a.priority === 'most') || near(b) - near(a)).slice(0, 2) : [];
  const rest = shown.filter((i) => i !== lead && !pair.includes(i)).sort((a, b) => Number(canTake(b)) - Number(canTake(a)));
  const headline = !items.length ? 'The list is still being made' : !left.length ? 'Every gift has been given' : done.length || started.length ? `${plural(left.length, 'gift')} still to give` : `${plural(items.length, 'gift')} to choose from`;
  const so = [done.length && `${done.length} already given`, started.length && `${started.length} started`].filter(Boolean).join(' and ');
  // On a milestone the goal is the point; at a wedding the gifts are.
  const goalsFirst = goals.length > 0 && (r.occasion === 'milestone' || items.length < goals.length + 2), one = goals.length === 1, giving = active && (left.some(canTake) || goals.some((g) => g.state === 'open'));
  const goalPart = goals.length > 0 && <section id="goals" tabIndex={-1} className={`goals ${goalsFirst ? 'is-first' : ''}`} aria-labelledby="goals-h"><div className="goals-head"><h2 id="goals-h">{one ? `One thing ${r.hosts} would love to do` : `What ${r.hosts} would love to do`}</h2><p className="muted">Not something a shop can wrap. Give any amount, and it goes straight to whoever has to be paid.</p></div><div className={`goal-list ${one ? '' : 'is-many'}`}>{goals.map((g) => <GoalCard key={g.id} g={g} slug={slug} wide={one} closed={!active} />)}</div></section>;
  const wishes = allWishes ? r.wishes : r.wishes.slice(0, 6);
  return <>
    {r.mine && <div style={{ background: 'var(--ink)', color: '#fff' }}><div className="wrap row between" style={{ paddingBlock: 9 }}><span>This is what your guests see.</span><span className="row" style={{ gap: 20 }}><Link className="link" to={`/me/r/${r.id}?tab=settings`}>Change cover</Link><Link className="link" to={`/me/r/${r.id}`}>Manage registry</Link></span></div></div>}
    <Mast r={r}>{giving && <div className="mast-go"><Button onClick={() => goTo(goalsFirst ? 'goals' : 'gifts')}>{goalsFirst ? 'See how to help' : 'Choose a gift'}<ArrowDown size={18} /></Button><a className={btn('secondary')} href={whatsapp(`${shareText(r)}\n${url}`)} target="_blank" rel="noopener noreferrer" onClick={shared}><WhatsAppIcon />Share</a></div>}
      {giving && <p className="mast-how">Give a whole gift or any part of one, from {rwf(MIN_CONTRIBUTION)}. You don’t need an account. <Link className="link" to="/help">How giving works</Link></p>}</Mast>
    {(!!receipts().length || !!session?.user) && <Waiting slug={slug} />}
    <div className="wrap page">{!active && <div style={{ marginBottom: 24 }}><Note title="This registry is closed">{r.hosts} {r.hosts.includes('&') ? 'aren’t' : 'isn’t'} taking more gifts, but you can still see the list.</Note></div>}
      {goalsFirst && goalPart}
      {(items.length > 0 || !goals.length) && <section id="gifts" tabIndex={-1} aria-labelledby="gifts-h"><div className="tally"><h2 id="gifts-h">{headline}</h2>{so && <p className="muted">{so[0]!.toUpperCase() + so.slice(1)}{done.length > 0 && left.length > 0 && <>. <button type="button" className="link" onClick={() => goTo('given')}>See them</button></>}</p>}</div>
        {left.length > 5 && filters.length > 1 && <div className="chips" role="group" aria-label="Show">{filters.map((f) => <button key={f.id} type="button" aria-pressed={f.id === (all ? 'all' : only)} onClick={() => setOnly(f.id)}>{f.label}</button>)}</div>}
        {!items.length ? <Empty title="No gifts yet">Check back soon, or ask {r.hosts} what they’d like.</Empty> : !left.length ? <p className="lead">Thank you to everyone who gave. {r.hosts} will see your messages.</p> : <>
          {lead && <Lead i={lead} slug={slug} live={active} />}
          {!!pair.length && <div className="pair">{pair.map((i) => <Tile key={i.id} i={i} slug={slug} live={active} />)}</div>}
          {all && !goalsFirst && lead && goalPart}
          {!!rest.length && <>{lead && <h3 className="also">Also on the list</h3>}<ul className="lines">{rest.map((i) => <Line key={i.id} i={i} slug={slug} live={active} />)}</ul></>}</>}</section>}
      {!goalsFirst && !(all && lead) && goalPart}
      {!!done.length && <section id="given" tabIndex={-1} className="given" aria-labelledby="given-h"><h2 id="given-h">Already given</h2><p className="muted">Thank you. These are taken care of.</p><ul>{done.map((i) => <li key={i.id}><Link to={`/r/${slug}/g/${i.id}`} replace preventScrollReset><span className="shot"><Pic src={i.image} pos={i.imagePos} /><i><Check size={16} /></i></span><strong>{i.name}</strong><small>{doneWord(i)}</small></Link></li>)}</ul></section>}</div>
    {!!r.wishes.length && <section className="band wishes-band"><div className="wrap"><h2>Messages for {r.hosts}</h2><ul className="wishes">{wishes.map((w, i) => <li key={i}><blockquote>{w.message}</blockquote><p>{w.name ?? 'Someone who’d rather not say'}</p></li>)}</ul>{r.wishes.length > wishes.length && <Button kind="secondary" onClick={() => setAllWishes(true)}>Read all {r.wishes.length} messages</Button>}</div></section>}
    {active && <section className="wrap pass-on"><div><h2>Who else would like to be part of this?</h2><p className="muted">A few people giving a little each often does it.</p></div><ShareButtons text={shareText(r)} url={url} onShare={shared} /></section>}
    {open && <GiftSheet key={open.id} i={open} r={r} onClose={() => nav(`/r/${slug}`, { replace: true, preventScrollReset: true })} onChange={l.reload} />}</>;
}
const doneWord = (i: GuestItem) => i.state === 'claimed' ? (i.gifted ? 'Given' : 'Reserved by a guest') : i.pot ? (i.pot.state === 'used' ? 'Paid for' : 'Collected') : i.orderStatus === 'delivered' ? 'Delivered' : i.orderStatus === 'dispatched' ? 'On its way' : 'Given';
/** What someone needs to know about a gift that can't be given right now. */
const pause = (i: GuestItem) => i.state === 'reserved' ? 'Someone is paying for this now' : i.state === 'unavailable' ? 'Out of stock for now' : '';
const act = (i: GuestItem) => i.state === 'funding' ? 'Add to this gift' : i.source !== 'partner' ? (i.group ? 'Buy it, or chip in' : 'Get this one') : i.group ? 'Give all or part' : 'Give this gift';
const Price = ({ i }: { i: GuestItem }) => <p>{i.price > 0 && i.source !== 'partner' && <span className="meta">About </span>}<span className="price">{i.price ? rwf(i.price) : 'Price not known'}</span>{i.qty > 1 && <span className="meta">{i.source === 'partner' ? ` each, ${i.qty - i.gifted} of ${i.qty} still needed` : `${i.price ? ' each' : ''}, ${i.qty} of them`}</span>}</p>;
/** Where a gift comes from, in the same words everywhere, because it decides what giving it involves. */
const From = ({ i }: { i: GuestItem }) => { const I = i.source === 'partner' ? Truck : i.source === 'external' ? ExternalLink : HandHeart; return <p className={`from is-${i.source}`}><I size={15} aria-hidden /><span>{i.source === 'partner' ? `Delivered by ${i.seller}` : i.source === 'external' ? `From ${i.seller}, another website` : `Their own request${i.seller ? `, from ${i.seller}` : ''}`}</span></p>; };
const Name = ({ i, slug }: { i: GuestItem; slug: string }) => <h3><Link to={`/r/${slug}/g/${i.id}`} replace preventScrollReset>{i.name}</Link></h3>;
/** A gift from another website often comes without a picture we may show, so its shop stands in for one. */
const Shot = ({ i }: { i: GuestItem }) => (i.image || i.source === 'partner' ? <div className="shot"><Pic src={i.image} pos={i.imagePos} /></div> : <div className="shot no-pic" aria-hidden>{i.source === 'custom' ? <HandHeart size={26} /> : <Store size={26} />}{i.source === 'external' && i.seller}</div>);
interface Shown { i: GuestItem; slug: string; live: boolean }
function Lead({ i, slug, live }: Shown) {
  return <article className="gift lead-gift"><Shot i={i} /><div className="body"><p className="flag">{i.raised ? `${percent(i.raised, i.share)}% there` : 'Most wanted'}</p><Name i={i} slug={slug} />{i.note && <p className="note-q">“{i.note}”</p>}<div className="stack-s"><Price i={i} /><From i={i} /></div>{i.raised > 0 && <Raised raised={i.raised} total={i.share} held={i.held} tall />}{i.givers > 0 && <p className="meta">{plural(i.givers, 'person has', 'people have')} given so far. {i.raised > 0 && 'Any amount brings it closer.'}</p>}{live && <p><span className={btn()} aria-hidden>{act(i)}</span></p>}</div></article>;
}
function Tile({ i, slug, live }: Shown) {
  return <article className="gift tile"><Shot i={i} /><div className="body"><Name i={i} slug={slug} /><Price i={i} /><From i={i} />{i.note && <p className="note-q">“{i.note}”</p>}{i.raised > 0 && <Raised raised={i.raised} total={i.share} held={i.held} />}{live && <p className="act" aria-hidden>{act(i)}</p>}</div></article>;
}
function Line({ i, slug, live }: Shown) {
  const off = pause(i); return <li className={`gift line ${off ? 'is-off' : ''}`}><Shot i={i} /><div className="body"><Name i={i} slug={slug} /><Price i={i} /><From i={i} />{i.note && <p className="note-q">“{i.note}”</p>}{i.raised > 0 && <Raised raised={i.raised} total={i.share} held={i.held} />}{off ? <p className="meta">{off}</p> : live && <p className="act" aria-hidden>{act(i)}</p>}</div></li>;
}
const partsLeft = (i: GuestItem) => i.remaining > 0, siteOf = (u: string) => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch { return 'their website'; } };
/** Everything needed to decide, with the button always in reach on a phone. The amount is chosen here, so checkout doesn't have to ask again. */
function GiftSheet({ i, r, onClose, onChange }: { i: GuestItem; r: GuestRegistry; onClose: () => void; onChange: () => void }) {
  const nav = useNavigate(), x = giveable(i), [way, setWay] = useState<Way>(() => startWay(x)), [claim, setClaim] = useState(false), pool = i.group && partsLeft(i), solo = i.source !== 'partner' && i.state === 'available' && !i.held, [how, setHow] = useState<'buy' | 'chip'>(solo && (!pool || i.price <= 50000) ? 'buy' : 'chip'), can = r.status === 'active' && canTake(i), shop = i.source === 'partner', due = dueFor(x, way), [error, setError] = useState('');
  const go = () => { if (way.kind === 'part') { const m = !due ? 'Choose or type an amount.' : due < x.min ? `The smallest amount is ${rwf(x.min)}.` : due > x.remaining ? `Only ${rwf(x.remaining)} is still needed.` : ''; if (m) return setError(m); } nav(`/r/${r.slug}/give/${i.id}?${way.kind === 'whole' ? `qty=${way.qty}` : `amount=${due}`}`); };
  const nudge = i.raised > 0 ? `We’re ${rwf(i.share - i.raised)} away from giving ${r.hosts} their ${inline(i.name)}. Can you add something?` : `Shall we give ${r.hosts} this together? ${i.name}, ${rwf(shop ? i.price : i.total)}.`;
  const paying = shop || (pool && how === 'chip'), from = i.seller || 'wherever you find it';
  const foot = !can || (!paying && !solo) ? undefined : paying ? <Button className="btn-block" onClick={go}>{due ? `Continue with ${rwf(due)}` : 'Continue'}</Button> : claim ? undefined : <Button className="btn-block" onClick={() => setClaim(true)}>I’ll get this one</Button>;
  return <Sheet title={i.name} onClose={onClose} wide foot={foot}><div className="sheet-gift">{i.image || shop ? <div className="shot"><Pic src={i.image} pos={i.imagePos} alt={i.name} /></div> : <Shot i={i} />}
    <div className="stack-s sheet-head"><Price i={i} /><From i={i} />{i.note && <p className="note-q">“{i.note}” <span className="muted">{r.hosts}</span></p>}</div><div className="stack sheet-rest">
    {i.state !== 'gifted' && (i.raised > 0 || i.held > 0) && <div className="stack-s"><Raised raised={i.raised} total={i.share} held={i.held} tall />{i.qty > 1 && <p className="meta">Towards one of the {i.qty} they’d like.</p>}{i.held > 0 && can && <p className="meta">{rwf(i.held)} more is being paid by another guest right now.</p>}</div>}
    {i.state === 'gifted' && i.pot && <Note tone="good" title={i.pot.state === 'used' ? 'This gift has been paid for' : i.raised >= i.share ? 'The whole price has been given' : 'This isn’t collecting any more'}>{i.pot.state === 'used' ? 'Everyone who chipped in made it happen.' : `${r.hosts} will now tell us who to pay for it.`} You can still choose something else.</Note>}{i.state === 'gifted' && !i.pot && <Note tone="good" title="This gift has been given">{i.orderStatus && ORDER_STATUS[i.orderStatus as OrderStatus].guest}. You can still choose something else.</Note>}{i.state === 'claimed' && <Note tone="good" title={i.gifted ? 'This gift has been given' : 'Another guest is getting this'}>You can still choose something else.</Note>}{i.state === 'reserved' && <Note title="Someone is paying for this now">If they don’t finish, it opens up again within 15 minutes.</Note>}{i.state === 'unavailable' && <Note tone="warn" title="Out of stock for now">We don’t take payment until the shop has it again.</Note>}
    {can && !shop && pool && solo && !claim && <Choice name="How to give this" value={how} onValue={setHow} options={[{ id: 'buy', label: 'Buy it yourself', hint: `You get it from ${from} and bring it to them.` }, { id: 'chip', label: 'Chip in towards it', hint: 'Pay any part here. Others can add theirs.' }]} />}
    {can && paying && <HowMuch x={x} way={way} onWay={(w) => { setWay(w); setError(''); }} error={error} />}
    {can && !paying && !solo && <Note title="Someone is giving towards this now">If they don’t finish, it opens up again within 15 minutes.</Note>}
    {can && !shop && !paying && solo && (claim ? <ClaimForm i={i} r={r} onDone={onChange} /> : <ol className="todo"><li>Tell us you’re getting it. We’ll reserve it, so nobody buys it twice.</li><li>Buy it from {from} and pay there. {i.price ? 'The price is an estimate, so check it first.' : 'We don’t know the price, so ask first.'}</li><li>Get it to {r.hosts}. We’ll show you how once you’ve reserved it.</li></ol>)}
    {can && !shop && paying && <ol className="todo"><li>We hold what people give until the price is covered.</li><li>We ask {r.hosts} which shop or seller to pay, check them, and pay them directly.</li><li>{r.hosts} can then collect the gift. Your receipt shows when it’s paid for.</li></ol>}
    <div className="about">{i.description && <p>{i.description}</p>}<p className="muted small">{shop ? `${stop(`Sold by ${i.seller}`)} ${stop(i.deliveryNote)}` : i.source === 'external' ? `Impano doesn’t sell this or check ${i.seller}.` : `${r.hosts} added this themselves. Impano doesn’t sell it, and we haven’t checked ${i.seller ? 'the seller' : 'the price'}.`}{can && !shop && paying && ` If it’s never covered, what you gave is handled the way you choose at checkout.`}{can && shop && i.group && ` ${r.shortfall === 'refund' ? 'If the total isn’t reached, you’re refunded.' : `If the total isn’t reached, ${r.hosts} can pay the difference or you’re refunded.`}`}</p>
      {i.url && <a className="link ask-friends" href={i.url} target="_blank" rel="noopener noreferrer nofollow"><ExternalLink size={17} />See it on {siteOf(i.url)}</a>}{can && i.group && <a className="link ask-friends" href={whatsapp(`${nudge}\n${registryUrl(r.slug)}`)} target="_blank" rel="noopener noreferrer"><WhatsAppIcon size={17} />Ask friends to join in</a>}</div></div></div></Sheet>;
}
function ClaimForm({ i, r, onDone }: { i: GuestItem; r: GuestRegistry; onDone: () => void }) {
  const [name, setName] = useState(''), [message, setMsg] = useState(''), [anon, setAnon] = useState(false), a = useAction(), nav = useNavigate(), say = useToast();
  const go = (e: FormEvent) => { e.preventDefault(); void a.run(async () => { const x = await api<{ token: string }>(`/r/${r.slug}/items/${i.id}/claim`, { name, message, anonymous: anon }); say('Reserved for you'); onDone(); nav(`/reserved/${x.token}`); }); };
  return <form className="stack" onSubmit={go}><Field label="Your name" error={a.field('name')}><Input value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" /></Field><Field label={`A message for ${r.hosts}`} optional error={a.field('message')}><Textarea rows={2} value={message} onChange={(e) => setMsg(e.target.value)} maxLength={400} /></Field><Toggle checked={anon} onChange={setAnon} label="Don’t show my name" />{a.error && !a.error.fields.name && <FormError error={a.error} />}<Button type="submit" busy={a.busy}>Reserve this gift</Button></form>;
}
