import { ArrowLeft, Trash2 } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router';
import { OCCASIONS, PRIVACY, occasion, rwf } from '../../shared/domain';
import { api, useAction } from '../lib/api';
import { plural } from '../lib/format';
import { useSession } from '../lib/session';
import { Catalogue, type Product } from '../ui/gifts';
import { Button, Choice, Field, FormError, Input, Note, PhotoInput, Pic, Sheet, Textarea } from '../ui/index';
import { LinkAdder } from './LinkAdder';
import { AuthFields } from './Auth';
import { type Draft, type DraftItem, clearDraft, loadDraft, sameItem, saveDraft } from './draft';
const FIRST: Record<string, string> = { baby: 'baby', graduation: 'tech' };
export default function Create() {
  const [sp] = useSearchParams(), nav = useNavigate(), { session } = useSession(), pre = sp.get('for');
  const [d, setD] = useState<Draft>(() => { const x = loadDraft(); return pre && OCCASIONS.some((o) => o.id === pre) ? { ...x, occasion: pre, step: x.step || 1 } : x; });
  const [err, setErr] = useState<Record<string, string>>({}), [basket, setBasket] = useState(false), [more, setMore] = useState(!!(d.story || d.cover)), [mode, setMode] = useState<'signup' | 'login'>('signup'), a = useAction(), top = useRef<HTMLHeadingElement>(null), first = useRef(true);
  const up = (x: Partial<Draft>) => setD((o) => ({ ...o, ...x })); useEffect(() => saveDraft(d), [d]);
  useEffect(() => { if (first.current) { first.current = false; return; } window.scrollTo(0, 0); top.current?.focus({ preventScroll: true }); }, [d.step]);
  const picked = useMemo(() => new Set(d.items.flatMap((i) => (i.productId ? [i.productId] : []))), [d.items]), total = d.items.reduce((s, i) => s + i.price, 0), o = occasion(d.occasion);
  const toggle = (p: Product) => up({ items: picked.has(p.id) ? d.items.filter((i) => i.productId !== p.id) : [...d.items, { source: 'partner', productId: p.id, name: p.name, image: p.image, price: p.price, seller: p.seller }] });
  const add = (i: DraftItem) => { if (!d.items.some((x) => sameItem(x, i))) up({ items: [...d.items, i] }); };
  const publish = () => a.run(async () => { const { step: _s, items, ...rest } = d; let cover = rest.cover; if (cover.startsWith('data:')) cover = (await api<{ url: string }>('/me/uploads', { image: cover })).url;
    const r = await api<{ id: string }>('/me/registries', { ...rest, cover, items: items.map((i) => (i.source === 'partner' ? { source: 'partner', productId: i.productId } : { source: 'external', name: i.name, url: i.url, image: i.image, price: i.price, seller: i.seller })) }); clearDraft(); nav(`/me/r/${r.id}?tab=share&new=1`, { replace: true }); });
  const next = () => { if (d.step === 1) { const x: Record<string, string> = {}; if (!d.title.trim()) x.title = 'Give your registry a title.'; if (!d.hosts.trim()) x.hosts = 'Tell guests who it’s for.'; setErr(x); if (Object.keys(x).length) return; } up({ step: d.step + 1 }); };
  if (session?.user && session.user.role !== 'customer') return <div className="wrap narrow page"><Note title="Registries belong to personal accounts">You’re signed in as a {session.user.role === 'admin' ? 'platform administrator' : 'shop'}. Sign out to create a registry.</Note></div>;
  const H = ({ children }: { children: string }) => <h1 ref={top} tabIndex={-1} style={{ fontSize: 'clamp(34px,5vw,54px)', outline: 'none' }}>{children}</h1>;
  return <><div className={`wrap page ${d.step === 0 || d.step === 2 ? '' : 'narrow'}`}><div className="stack" style={{ gap: 26 }}><ol className="steps" aria-label={`Step ${d.step + 1} of 4`}>{[0, 1, 2, 3].map((i) => <li key={i} className={i <= d.step ? 'is-on' : ''} />)}</ol>
    {d.step === 0 && <>{H({ children: 'What are you celebrating?' })}<div className="occ-pick">{OCCASIONS.map((x) => <button key={x.id} aria-pressed={d.occasion === x.id} onClick={() => up({ occasion: x.id, step: 1 })}><Pic src={`/img/s/${x.cover}.jpg`} /><b>{x.label}</b></button>)}</div></>}
    {d.step === 1 && <>{H({ children: 'Tell guests what it’s for' })}<Field label="Title" error={err.title}><Input value={d.title} placeholder={o.prompt} maxLength={80} onChange={(e) => up({ title: e.target.value })} /></Field><Field label="Who are the gifts for?" hint="This is how we’ll refer to you, like “Aline & Eric” or “Keza”." error={err.hosts}><Input value={d.hosts} maxLength={80} onChange={(e) => up({ hosts: e.target.value })} /></Field><Field label="Date" optional><Input type="date" value={d.eventDate} onChange={(e) => up({ eventDate: e.target.value })} /></Field>
      {more ? <><Field label="A few words for your guests" optional><Textarea rows={4} maxLength={1200} value={d.story} onChange={(e) => up({ story: e.target.value })} /></Field><div className="field"><label>Cover photo <span>(optional)</span></label><p className="hint">Without one, we’ll use a picture that suits the occasion.</p><PhotoInput endpoint={null} value={d.cover} onValue={(cover) => up({ cover })} /></div></> : <p><button className="link" onClick={() => setMore(true)}>Add a message and photo</button> <span className="muted">or do it later</span></p>}</>}
    {d.step === 2 && <><div className="stack-s">{H({ children: 'Choose your gifts' })}<p className="lead">Mix small and large. Anything over 100,000 RWF can be paid for by several people together. You can change the list at any time.</p></div><LinkAdder onAdd={add} /><Catalogue key={d.occasion} first={FIRST[d.occasion] ?? ''} picked={picked} onPick={toggle} /></>}
    {d.step === 3 && <>{H({ children: 'Who can see it?' })}<Choice name="Privacy" value={d.privacy} onValue={(privacy) => up({ privacy })} options={PRIVACY.map((p) => ({ id: p.id, label: p.label, hint: p.hint }))} />
      {session?.user ? <p className="muted">It will be saved to your account, {session.user.name}.</p> : <div className="stack" style={{ marginTop: 14 }}><h2 style={{ fontSize: 28 }}>{mode === 'signup' ? 'Last thing: save it to an account' : 'Sign in to save it'}</h2><AuthFields key={mode} mode={mode} submit="Publish my registry" onDone={(s) => { if (s.user?.role === 'customer') void publish(); }} /><p><button className="link" onClick={() => setMode(mode === 'signup' ? 'login' : 'signup')}>{mode === 'signup' ? 'I already have an account' : 'I’m new here'}</button></p></div>}<FormError error={a.error} /></>}
  </div></div>
    {d.step > 0 && <div className="wiz-foot"><div className="wrap"><Button kind="quiet" onClick={() => up({ step: d.step - 1 })}><ArrowLeft size={18} />Back</Button>{d.step === 2 && <button className="link" onClick={() => setBasket(true)} disabled={!d.items.length}>{plural(d.items.length, 'gift')}</button>}{d.step < 3 ? <Button onClick={next}>{d.step === 2 && !d.items.length ? 'Skip for now' : 'Continue'}</Button> : session?.user ? <Button busy={a.busy} onClick={publish}>Publish my registry</Button> : <span className="muted small">Free to create</span>}</div></div>}
    {basket && <Sheet title="Your list so far" onClose={() => setBasket(false)} foot={<strong style={{ marginRight: 'auto' }}>{rwf(total)} in total</strong>}>{d.items.map((i) => <div className="own-row" key={i.productId ?? i.url! + i.name}><Pic src={i.image} /><div><strong>{i.name}</strong><p className="muted small">{rwf(i.price)}, {i.seller}</p></div><button className="icon-btn" aria-label={`Remove ${i.name}`} onClick={() => up({ items: d.items.filter((x) => x !== i) })}><Trash2 size={18} /></button></div>)}{!d.items.length && <p className="muted">Nothing here yet.</p>}</Sheet>}
  </>;
}
