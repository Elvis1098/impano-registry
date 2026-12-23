import { Check, ExternalLink, Gift, Lock, Users } from 'lucide-react';
import { type CSSProperties, type FormEvent, type ReactNode, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { MIN_CONTRIBUTION, ORDER_STATUS, type OrderStatus, PRIORITIES, occasion, rwf } from '../../shared/domain';
import { api, registryCode, useAction, useLoad } from '../lib/api';
import { countdown, inline, longDate, plural } from '../lib/format';
import { receipts, useGiven } from '../lib/given';
import { useSession } from '../lib/session';
import { registryUrl, whatsapp } from '../lib/share';
import { type Goal, GoalCard } from '../ui/goals';
import { Avatar } from '../ui/photo';
import { Button, Empty, Failed, Field, FormError, Input, Note, Pic, Raised, ShareButtons, Sheet, Skeleton, Textarea, Toggle, WhatsAppIcon, btn, useToast } from '../ui/index';
export interface GuestItem { id: string; name: string; image: string; source: 'partner' | 'external'; seller: string; url: string | null; category: string | null; price: number; qty: number; total: number; priority: string; note: string; group: boolean; state: 'available' | 'funding' | 'reserved' | 'unavailable' | 'gifted' | 'claimed'; raised: number; held: number; remaining: number; left: number; gifted: number; givers: number; orderStatus: string | null; deliveryNote: string; description: string }
export interface GuestRegistry { slug: string; id?: string; mine: boolean; occasion: string; title: string; hosts: string; story: string; eventDate: string | null; cover: string; coverPos: string; avatar: string; status: string; shortfall: string; privacy: string; items: GuestItem[]; goals: Goal[]; givers: number; wishes: { name: string | null; message: string; at: string }[] }
const GROUND: Record<string, string> = { wedding: '#eadfd3', birthday: '#ecd3c8', baby: '#d8dccf', home: '#e0bfb0', graduation: '#e6dccb', anniversary: '#eadfd3', milestone: '#efdccb', festive: '#e0bfb0' };
export const isDone = (i: GuestItem) => i.state === 'gifted' || i.state === 'claimed';
const shareText = (r: GuestRegistry) => `${r.title}: here’s the gift registry.`;

export function CodeGate({ slug, message, onOpen, wrong }: { slug: string; message: string; onOpen: () => void; wrong: boolean }) {
  const [v, set] = useState('');
  return <div className="wrap narrow page"><form className="stack" onSubmit={(e) => { e.preventDefault(); registryCode.set(slug, v.trim().toUpperCase()); onOpen(); }}><Lock size={34} /><h1 style={{ fontSize: 42 }}>This one’s private</h1><p className="lead">{wrong ? 'Enter the code from the message you were sent.' : `${message} Enter the code they sent you.`}</p><Field label="Access code" error={wrong ? message : undefined}><Input value={v} onChange={(e) => set(e.target.value)} autoCapitalize="characters" autoComplete="off" required style={{ letterSpacing: '.12em', textTransform: 'uppercase' }} /></Field><p><Button type="submit">Open the registry</Button></p></form></div>;
}
/** The top of a registry. Also shown while creating one, so what's previewed is what's published. */
export function Mast({ r, children }: { r: { occasion: string; title: string; hosts: string; eventDate: string | null; story: string; cover: string; coverPos: string; avatar?: string }; children?: ReactNode }) {
  const o = occasion(r.occasion), left = r.eventDate && countdown(r.eventDate);
  return <header className="mast" style={{ '--mast': GROUND[r.occasion] ?? '#eadfd3' } as CSSProperties}><div className="mast-in"><div className="mast-text"><p className="row" style={{ fontWeight: 600, gap: 10 }}>{r.avatar && <Avatar photo={r.avatar} name={r.hosts} size={38} />}{o.id === 'other' ? 'Gift registry' : `${o.label} registry`}</p><h1>{r.title}</h1>
    {r.eventDate && <p className="when">{longDate(r.eventDate)}{left && <span>, {left.toLowerCase()}</span>}</p>}{r.story && <p className="prose">{r.story}</p>}{children}</div><div className="cover"><Pic src={r.cover} pos={r.coverPos} eager /></div></div></header>;
}
/** Someone who gave here may have a question waiting, and might not have seen the message. */
function Waiting({ slug }: { slug: string }) {
  const { session } = useSession(), { list } = useGiven(!!session?.user), q = list?.find((g) => g.slug === slug && g.question); if (!q) return null;
  return <div className="wrap" style={{ paddingTop: 22 }}><Note tone="warn" title={`${q.hosts} would like to ask you about your gift`} action={<Link className={btn('secondary', 'btn-s')} to={`/receipt/${q.token}`}>See the question</Link>}>Nothing changes unless you agree.</Note></div>;
}
export default function RegistryPage() {
  const { slug = '', gift } = useParams(), { session } = useSession(), l = useLoad<GuestRegistry>(`/r/${slug}`), nav = useNavigate(), r = l.data;
  const [only, setOnly] = useState('all');
  useEffect(() => { if (!r || r.mine) return; const k = `seen:${slug}`; try { if (sessionStorage.getItem(k)) return; sessionStorage.setItem(k, '1'); } catch { /* count it anyway */ } void api(`/r/${slug}/seen`, {}).catch(() => {}); }, [!!r, slug]);
  // Someone else may be giving at the same time, so refresh when the guest comes back to the tab.
  useEffect(() => { const f = () => { if (document.visibilityState === 'visible') void l.reload(); }; document.addEventListener('visibilitychange', f); return () => document.removeEventListener('visibilitychange', f); }, [l.reload]);
  useEffect(() => { if (r) document.title = `${r.title}: gift registry`; }, [r]);
  const items = r?.items ?? [], goals = r?.goals ?? [], done = items.filter(isDone), funding = items.filter((i) => i.state === 'funding');
  const filters = useMemo(() => [
    { id: 'all', label: 'All gifts', f: () => true }, { id: 'open', label: 'Still available', f: (i: GuestItem) => !isDone(i) && i.state !== 'unavailable' }, { id: 'group', label: 'Give together', f: (i: GuestItem) => i.group && !isDone(i) }, { id: 'small', label: 'Under 50,000 RWF', f: (i: GuestItem) => i.price < 50000 && !isDone(i) },
  ].map((x) => ({ ...x, n: items.filter(x.f).length })).filter((x) => x.id === 'all' || x.n > 0), [items]);
  if (l.error?.code === 'code_required' || l.error?.code === 'wrong_code') return <CodeGate slug={slug} message={l.error.message} wrong={l.error.code === 'wrong_code'} onOpen={() => void l.reload()} />;
  if (l.error) return <Failed error={l.error} retry={l.reload} />;
  if (!r) return <div className="wrap page"><Skeleton /></div>;
  const shown = items.filter(filters.find((f) => f.id === only)?.f ?? (() => true)).sort((a, b) => Number(isDone(a)) - Number(isDone(b)));
  const lead = only === 'all' ? shown.find((i) => i.group && i.state === 'funding') ?? shown.find((i) => i.group && !isDone(i) && i.state !== 'unavailable') : undefined;
  const open = gift ? items.find((i) => i.id === gift) : undefined, url = registryUrl(slug), shared = () => void api(`/r/${slug}/shared`, {}).catch(() => {});
  const headline = !items.length ? 'The list is still being made' : done.length === items.length ? 'Every gift has been given' : done.length || funding.length ? `${done.length} of ${plural(items.length, 'gift')} given${funding.length ? `, ${funding.length} more started` : ''}` : `${plural(items.length, 'gift')} to choose from`;
  // On a milestone the goal is the point; at a wedding the gifts are.
  const goalsFirst = goals.length > 0 && (r.occasion === 'milestone' || items.length < goals.length + 2), one = goals.length === 1;
  const goalPart = goals.length > 0 && <section id="goals" className={`goals ${goalsFirst ? 'is-first' : ''}`} aria-labelledby="goals-h"><div className="tally"><div className="stack-s"><h2 id="goals-h" style={{ maxWidth: '26ch' }}>{one ? `One thing ${r.hosts} would love to do` : `What ${r.hosts} would love to do`}</h2><p className="muted">Not something a shop can wrap. Give any amount, and it goes straight to whoever has to be paid.</p></div></div><div className={`goal-list ${one ? '' : 'is-many'}`}>{goals.map((g) => <GoalCard key={g.id} g={g} slug={slug} wide={one} closed={r.status !== 'active'} />)}</div></section>;
  return <>
    {r.mine && <div style={{ background: 'var(--ink)', color: '#fff' }}><div className="wrap row between" style={{ paddingBlock: 9 }}><span>This is what your guests see.</span><span className="row" style={{ gap: 20 }}><Link className="link" to={`/me/r/${r.id}?tab=settings`}>Change cover</Link><Link className="link" to={`/me/r/${r.id}`}>Manage registry</Link></span></div></div>}
    <Mast r={r}><div className="mast-share"><ShareButtons text={shareText(r)} url={url} onShare={shared} /></div></Mast>
    {(!!receipts().length || !!session?.user) && <Waiting slug={slug} />}
    <div className="wrap page">{r.status !== 'active' && <div style={{ marginBottom: 24 }}><Note title="This registry is closed">{r.hosts} {r.hosts.includes('&') ? 'aren’t' : 'isn’t'} taking more gifts, but you can still see the list.</Note></div>}
      {goalsFirst && goalPart}{(items.length > 0 || !goals.length) && <><div className="tally"><h2>{headline}</h2><p className="row" style={{ gap: 20 }}>{!goalsFirst && goals.length > 0 && <a className="link" href="#goals" onClick={(e) => { e.preventDefault(); document.getElementById('goals')?.scrollIntoView({ behavior: 'smooth' }); }}>{goals.length === 1 ? 'There’s a goal too' : `There are ${goals.length} goals too`}</a>}<Link className="link" to="/help">How giving works</Link></p></div>
      {items.length > 4 && <div className="filters"><div className="chips" role="group" aria-label="Show">{filters.map((f) => <button key={f.id} aria-pressed={only === f.id} onClick={() => setOnly(f.id)}>{f.label}</button>)}</div></div>}
      {!items.length ? <Empty title="No gifts yet">Check back soon, or ask {r.hosts} what they’d like.</Empty> : <div className="grid">{lead && <GiftCard i={lead} slug={slug} wide />}{shown.filter((i) => i !== lead).map((i) => <GiftCard key={i.id} i={i} slug={slug} />)}</div>}</>}{!goalsFirst && goalPart}</div>
    {!!r.wishes.length && <section className="band" style={{ background: 'var(--blush)' }}><div className="wrap"><h2 style={{ marginBottom: 34 }}>Messages for {r.hosts}</h2><ul className="wishes">{r.wishes.map((w, i) => <li key={i}><blockquote>{w.message}</blockquote><p>{w.name ?? 'Someone who’d rather not say'}</p></li>)}</ul></div></section>}
    <div className="sticky-share"><a className={btn('leaf')} href={whatsapp(`${shareText(r)}\n${url}`)} target="_blank" rel="noopener noreferrer" onClick={shared}><WhatsAppIcon />Share this registry</a></div>
    {open && <GiftSheet i={open} r={r} onClose={() => nav(`/r/${slug}`, { replace: true, preventScrollReset: true })} onChange={l.reload} />}</>;
}
const stamp = (i: GuestItem) => i.state === 'gifted' ? <span className="stamp"><Check size={17} />{i.group ? 'Fully funded' : 'Given'}{i.orderStatus === 'delivered' ? ' and delivered' : i.orderStatus === 'dispatched' ? ', on its way' : ''}</span> : i.state === 'claimed' ? <span className="stamp"><Check size={17} />{i.gifted ? 'Given' : 'Reserved by a guest'}</span> : i.state === 'reserved' ? <span className="stamp is-grey">Someone is paying for this now</span> : i.state === 'unavailable' ? <span className="stamp is-grey">Out of stock for now</span> : null;
function GiftCard({ i, slug, wide }: { i: GuestItem; slug: string; wide?: boolean }) {
  const act = i.state === 'funding' ? 'Add to this gift' : i.state === 'available' ? (i.source === 'external' ? 'Buy from another shop' : i.group ? 'Give all or part' : 'Give this gift') : 'See details';
  return <article className={`gift ${wide ? 'is-wide' : ''} ${isDone(i) ? 'is-done' : ''}`}><div className="shot"><Pic src={i.image} />{i.priority === 'most' && !isDone(i) && <span className="want">{PRIORITIES[0].label}</span>}{stamp(i)}</div>
    <div className="body"><h3><Link to={`/r/${slug}/g/${i.id}`} replace preventScrollReset>{i.name}</Link></h3><p><span className="price">{rwf(i.price)}</span>{i.qty > 1 && <span className="meta"> each, {i.left ? `${i.left} of ${i.qty} still needed` : `${i.qty} given`}</span>}</p>{(i.group && i.raised > 0) || wide ? <Raised raised={i.raised} total={i.total} held={i.held} tall={wide} /> : null}{wide && i.note && <p className="note-q">“{i.note}”</p>}{wide && i.givers > 0 && <p className="meta">{plural(i.givers, 'person has', 'people have')} given so far</p>}
      {i.source === 'external' && <p className="meta row" style={{ gap: 6 }}><ExternalLink size={14} />Sold on {i.seller}</p>}{!isDone(i) && (wide ? <p style={{ marginTop: 6 }}><span className={btn()}>{act}</span></p> : <p className="act">{act}</p>)}</div></article>;
}
function GiftSheet({ i, r, onClose, onChange }: { i: GuestItem; r: GuestRegistry; onClose: () => void; onChange: () => void }) {
  const nav = useNavigate(), [qty, setQty] = useState(1), [claim, setClaim] = useState(false);
  const go = (amount?: number) => nav(`/r/${r.slug}/give/${i.id}?${new URLSearchParams({ ...(amount ? { amount: String(amount) } : {}), ...(qty > 1 ? { qty: String(qty) } : {}) })}`);
  const canGive = r.status === 'active' && (i.state === 'available' || i.state === 'funding'), quick = [10000, 20000, 50000, 100000].filter((n) => n < i.remaining);
  const nudge = i.raised > 0 ? `We’re ${rwf(i.total - i.raised)} away from giving ${r.hosts} their ${inline(i.name)}. Can you add something?` : `Shall we give ${r.hosts} this together? ${i.name}, ${rwf(i.total)}.`;
  return <Sheet title={i.name} onClose={onClose} wide><div className="sheet-gift"><div className="shot"><Pic src={i.image} alt={i.name} /></div><div className="stack">
    <p className="big">{rwf(i.price)}{i.qty > 1 && <span className="muted" style={{ font: '400 16px var(--sans)' }}> each</span>}</p>{i.note && <p className="note-q" style={{ fontStyle: 'italic' }}>“{i.note}” <span className="muted">{r.hosts}</span></p>}{i.description && <p>{i.description}</p>}
    <p className="muted small">{i.source === 'external' ? `Sold on ${i.seller}. You’ll buy it there, and arrange delivery yourself.` : `Sold by ${i.seller}. ${i.deliveryNote}`}</p>
    {i.group && (i.raised > 0 || i.held > 0) && <Raised raised={i.raised} total={i.total} held={i.held} tall />}
    {i.held > 0 && canGive && <p className="muted small">{rwf(i.held)} more is being paid by another guest right now.</p>}
    {i.state === 'gifted' && <Note tone="good" title="This gift has been given">{i.orderStatus && ORDER_STATUS[i.orderStatus as OrderStatus].guest}. You can still choose something else.</Note>}{i.state === 'claimed' && <Note tone="good" title={i.gifted ? 'This gift has been given' : 'Another guest is getting this'}>You can still choose something else.</Note>}{i.state === 'reserved' && <Note title="Someone is paying for this now">If they don’t finish, it opens up again within 15 minutes.</Note>}{i.state === 'unavailable' && <Note tone="warn" title="Out of stock for now">We don’t take payment until the shop has it again.</Note>}
    {canGive && i.source === 'partner' && !i.group && <>{i.left > 1 && <div className="row"><Stepperish value={qty} set={setQty} max={i.left} /></div>}<Button onClick={() => go()}><Gift size={19} />Give this gift{qty > 1 && `, ${rwf(qty * i.price)}`}</Button></>}
    {canGive && i.group && <><Button onClick={() => go()}>{i.raised + i.held > 0 ? `Cover the rest, ${rwf(i.remaining)}` : `Give the whole gift`}</Button>{i.remaining > MIN_CONTRIBUTION && <><p style={{ fontWeight: 640, display: 'flex', gap: 8, alignItems: 'center' }}><Users size={18} />Or give part of it</p><div className="quick" style={{ gridTemplateColumns: 'repeat(2,1fr)' }}>{quick.map((n) => <button key={n} onClick={() => go(n)}>{rwf(n)}</button>)}<button onClick={() => go(-1)}>Another amount</button></div></>}
      <p className="muted small">{r.shortfall === 'refund' ? 'If the total isn’t reached, you’re refunded.' : `If the total isn’t reached, ${r.hosts} can pay the difference.`} At checkout you choose whether your money may go to something else here if plans change.</p>
      <a className="link" style={{ display: 'inline-flex', gap: 8, alignItems: 'center' }} href={whatsapp(`${nudge}\n${registryUrl(r.slug)}`)} target="_blank" rel="noopener noreferrer"><WhatsAppIcon size={17} />Ask friends to join in</a></>}
    {canGive && i.source === 'external' && (claim ? <ClaimForm i={i} r={r} onDone={onChange} /> : <><Button onClick={() => setClaim(true)}>I’ll get this one</Button><p className="muted small">We’ll mark it as reserved so nobody buys it twice, then send you to {i.seller}. The price is what {r.hosts} entered and may have changed.</p></>)}</div></div></Sheet>;
}
function Stepperish({ value, set, max }: { value: number; set: (n: number) => void; max: number }) { return <Field label="How many?"><select className="input" value={value} onChange={(e) => set(Number(e.target.value))}>{Array.from({ length: Math.min(max, 20) }, (_, k) => <option key={k} value={k + 1}>{k + 1}</option>)}</select></Field>; }
function ClaimForm({ i, r, onDone }: { i: GuestItem; r: GuestRegistry; onDone: () => void }) {
  const [name, setName] = useState(''), [message, setMsg] = useState(''), [anon, setAnon] = useState(false), a = useAction(), nav = useNavigate(), say = useToast();
  const go = (e: FormEvent) => { e.preventDefault(); void a.run(async () => { const x = await api<{ token: string }>(`/r/${r.slug}/items/${i.id}/claim`, { name, message, anonymous: anon }); say('Reserved for you'); onDone(); nav(`/reserved/${x.token}`); }); };
  return <form className="stack" onSubmit={go}><Field label="Your name" error={a.field('name')}><Input value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" /></Field><Field label={`A message for ${r.hosts}`} optional error={a.field('message')}><Textarea rows={2} value={message} onChange={(e) => setMsg(e.target.value)} maxLength={400} /></Field><Toggle checked={anon} onChange={setAnon} label="Don’t show my name" />{a.error && !a.error.fields.name && <FormError error={a.error} />}<Button type="submit" busy={a.busy}>Reserve this gift</Button></form>;
}
