/** Gifts no Impano shop sells: something from another website, or anything at all, described by the person who wants it. */
import { Camera, Link2, Move, Pencil, Trash2 } from 'lucide-react';
import { type FormEvent, type ReactNode, useRef, useState } from 'react';
import { CENTRE, MIN_POT, PRIORITIES, rwf } from '../../shared/domain';
import { ApiError, api, useAction } from '../lib/api';
import { plural } from '../lib/format';
import { shrink } from '../lib/share';
import {
  Button,
  Field,
  FormError,
  Input,
  Money,
  Note,
  Pic,
  Select,
  Sheet,
  Stepper,
  Textarea,
  Toggle,
} from '../ui/index';
import { PhotoEditor } from '../ui/photo';
import type { DraftItem } from './draft';
export interface OwnGift {
  source: 'external' | 'custom';
  name: string;
  about: string;
  image: string;
  imagePos: string;
  price: number | null;
  seller: string;
  url: string;
  note: string;
  qty: number;
  priority: string;
  group: boolean;
}
export const newGift = (source: OwnGift['source'], x: Partial<OwnGift> = {}): OwnGift => ({
  name: '',
  about: '',
  image: '',
  imagePos: CENTRE,
  price: null,
  seller: '',
  url: '',
  note: '',
  qty: 1,
  priority: 'love',
  group: true,
  ...x,
  source,
});
export const toDraft = (g: OwnGift): DraftItem => ({ ...g, price: g.price ?? 0 });
export const fromDraft = (i: DraftItem): OwnGift =>
  newGift(i.source === 'custom' ? 'custom' : 'external', {
    ...i,
    price: i.price || null,
    url: i.url ?? '',
    group: i.group ?? false,
  } as Partial<OwnGift>);
/** What the API takes. A pasted address may lack its https://, which people shouldn't have to know about. */
export const toApi = ({ group, price, url, ...g }: OwnGift) => ({
  ...g,
  price,
  url: url.trim() && !/^https?:\/\//i.test(url.trim()) ? `https://${url.trim()}` : url.trim(),
  group: group && (price ?? 0) * g.qty >= MIN_POT,
});
export const keepPhoto = async (src: string) =>
  src.startsWith('data:') ? (await api<{ url: string }>('/me/uploads', { image: src })).url : src;
/** The site a pasted address leads to, or nothing if it isn't an address. */
const siteOf = (s: string) => {
  try {
    const t = s.trim(),
      u = new URL(/^https?:\/\//i.test(t) ? t : `https://${t}`);
    return /\s/.test(t) || !/\.[a-z]{2,}$/i.test(u.hostname) ? '' : u.hostname.replace(/^www\./, '');
  } catch {
    return '';
  }
};
const NOT_LINK = 'That doesn’t look like a link. Copy it from your browser’s address bar.';
const FILE = 'That file couldn’t be opened as a photo. Try a JPG or PNG.';

/** The photo, first and largest, because it says most of what the words would. On a phone, tapping it offers the camera. */
function PhotoFirst({
  value,
  pos,
  onChange,
}: {
  value: string;
  pos: string;
  onChange: (src: string, pos: string) => void;
}) {
  const file = useRef<HTMLInputElement>(null),
    [bad, setBad] = useState(''),
    [move, setMove] = useState(false),
    [busy, setBusy] = useState(false);
  const take = async (f?: File) => {
    if (!f) return;
    setBusy(true);
    setBad('');
    try {
      onChange(await shrink(f, 1200), CENTRE);
    } catch {
      setBad(FILE);
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="snap">
      <input
        ref={file}
        type="file"
        accept="image/*"
        aria-label="Photo of the gift"
        className="vh"
        tabIndex={-1}
        onChange={(e) => {
          void take(e.target.files?.[0]);
          e.target.value = '';
        }}
      />
      {value ? (
        <>
          <div className="snap-pic">
            <Pic src={value} pos={pos} eager alt="Your photo" />
          </div>
          <div className="row">
            <Button kind="secondary" className="btn-s" busy={busy} onClick={() => file.current?.click()}>
              <Camera size={17} />
              Change
            </Button>
            <Button kind="quiet" className="btn-s" onClick={() => setMove(true)}>
              <Move size={16} />
              Adjust
            </Button>
            <Button kind="quiet" className="btn-s" onClick={() => onChange('', CENTRE)}>
              Remove
            </Button>
          </div>
        </>
      ) : (
        <button type="button" className="snap-add" disabled={busy} onClick={() => file.current?.click()}>
          <Camera size={30} />
          <strong>{busy ? 'Opening your photo…' : 'Add a photo'}</strong>
          <small>Take one now, or use a photo or screenshot you already have.</small>
        </button>
      )}
      {bad && (
        <p className="err" role="alert">
          {bad}
        </p>
      )}
      {move && (
        <PhotoEditor
          title="Adjust the photo"
          ratio="1/1"
          gallery={false}
          signedIn={false}
          usual=""
          value={{ src: value, pos }}
          onSave={(p) => onChange(p.src, p.src ? p.pos : CENTRE)}
          onClose={() => setMove(false)}
        />
      )}
    </div>
  );
}
export interface Locked {
  taken: boolean;
  paid: number;
}
/** One form for adding and editing. `locked` says what people have already done, which fixes the parts they relied on. */
export function GiftForm({
  start,
  edit,
  note,
  locked,
  foot,
  children,
  onSave,
  onClose,
}: {
  start: OwnGift;
  edit?: boolean;
  note?: string;
  locked?: Locked;
  foot?: ReactNode;
  children?: ReactNode;
  onSave: (g: OwnGift) => Promise<unknown>;
  onClose: () => void;
}) {
  const [g, set] = useState(start),
    [unknown, setUnknown] = useState(!!edit && start.source === 'custom' && !start.price),
    [more, setMore] = useState(start.qty > 1 || start.priority !== 'love' || !!edit),
    a = useAction(),
    up = (x: Partial<OwnGift>) => set((o) => ({ ...o, ...x })),
    link = g.source === 'external',
    fixed = !!locked && (locked.taken || locked.paid > 0),
    total = (g.price ?? 0) * g.qty,
    canPot = total >= MIN_POT;
  const save = () =>
    a.run(async () => {
      const f: Record<string, string> = {};
      if (!g.name.trim()) f.name = 'Say what the gift is.';
      if (!unknown && (!g.price || g.price < 500))
        f.price = link
          ? 'Enter a price of at least 500 RWF.'
          : 'Enter roughly what it costs, or tick that you don’t know.';
      if (link && !g.url.trim()) f.url = 'Paste the link to it.';
      else if (g.url.trim() && !siteOf(g.url)) f.url = link ? NOT_LINK : `${NOT_LINK} Or leave it empty.`;
      if (Object.keys(f).length) throw new ApiError(422, 'invalid', '', f);
      await onSave({ ...g, name: g.name.trim(), price: unknown ? null : g.price });
      onClose();
    });
  const seen = ['name', 'about', 'price', 'seller', 'url', 'note'],
    other = a.error && !seen.some((k) => a.error!.fields[k]);
  return (
    <Sheet
      title={edit ? 'Edit this gift' : link ? 'Check the details' : 'Add your own gift'}
      onClose={onClose}
      foot={
        <>
          {foot ?? (
            <Button kind="quiet" onClick={onClose}>
              Cancel
            </Button>
          )}
          <Button busy={a.busy} onClick={save}>
            {edit ? 'Save' : 'Add to my list'}
          </Button>
        </>
      }
    >
      <div className="stack own-gift">
        {children}
        {note && <Note>{note}</Note>}
        {fixed && (
          <Note>
            {locked!.taken
              ? 'A guest has reserved this, so its name, price and quantity are fixed.'
              : `People have given ${rwf(locked!.paid)} towards this, so what it is can’t change. You can correct the price, and we’ll tell them.`}
          </Note>
        )}
        <PhotoFirst
          value={g.image}
          pos={g.imagePos}
          onChange={(image, imagePos) => up({ image, imagePos })}
        />
        <Field label="What is it?" error={a.field('name')}>
          <Input
            value={g.name}
            maxLength={140}
            disabled={fixed}
            placeholder={link ? '' : 'A green hoodie, a football, a carved stool'}
            onChange={(e) => up({ name: e.target.value })}
          />
        </Field>
        <Field
          label="Describe it"
          optional
          hint="Anything that helps someone recognise the right one."
          error={a.field('about')}
        >
          <Textarea
            rows={2}
            maxLength={600}
            value={g.about}
            onChange={(e) => up({ about: e.target.value })}
          />
        </Field>
        <div className="stack-s">
          {unknown ? (
            <p className="field-name">Price not known</p>
          ) : (
            <Field
              label={
                g.qty > 1 ? 'About how much does one cost?' : link ? 'Price' : 'About how much does it cost?'
              }
              error={a.field('price')}
            >
              <Money value={g.price} disabled={locked?.taken} onValue={(price) => up({ price })} />
            </Field>
          )}
          {!link && !fixed && (
            <label className="tick">
              <input
                type="checkbox"
                checked={unknown}
                onChange={(e) => {
                  setUnknown(e.target.checked);
                  a.clear();
                }}
              />
              I don’t know the price
            </label>
          )}
        </div>
        <Field
          label={link ? 'Shop' : 'Where can people get it?'}
          optional
          hint={link ? undefined : 'A shop, a market stall, a person who makes it, an Instagram page.'}
          error={a.field('seller')}
        >
          <Input value={g.seller} maxLength={80} onChange={(e) => up({ seller: e.target.value })} />
        </Field>
        <Field label="Link" optional={!link} error={a.field('url')}>
          <Input
            inputMode="url"
            autoCapitalize="none"
            value={g.url}
            maxLength={2000}
            placeholder="https://"
            onChange={(e) => up({ url: e.target.value })}
          />
        </Field>
        <Field
          label="Anything they should get right?"
          optional
          hint="Size, colour, who to ask for."
          error={a.field('note')}
        >
          <Input
            value={g.note}
            maxLength={200}
            placeholder="Size M, and any colour but black"
            onChange={(e) => up({ note: e.target.value })}
          />
        </Field>
        {more ? (
          <div className="two">
            <Field label="How much would you love it?">
              <Select value={g.priority} onChange={(e) => up({ priority: e.target.value })}>
                {PRIORITIES.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.label}
                  </option>
                ))}
              </Select>
            </Field>
            <div className="field">
              <label>How many?</label>
              {fixed ? <p>{g.qty}</p> : <Stepper value={g.qty} onValue={(qty) => up({ qty })} />}
            </div>
          </div>
        ) : (
          <p>
            <button type="button" className="link" onClick={() => setMore(true)}>
              Need more than one, or want it most of all?
            </button>
          </p>
        )}
        <div className="ways">
          <h3>How people can give it</h3>
          <p>
            <strong>Buy it themselves.</strong> They reserve it here so nobody else gets it, buy it wherever
            you’ve said, and bring it to you.
          </p>
          {fixed ? null : (
            <Toggle
              checked={g.group && canPot && !unknown}
              disabled={!canPot || unknown}
              onChange={(group) => up({ group })}
              label="Or chip in together"
              hint={
                unknown || !g.price
                  ? 'Needs a price, so people know how much is left.'
                  : !canPot
                    ? `For gifts from ${rwf(MIN_POT)}.`
                    : 'When it’s all there, you tell us the shop or seller and we pay them. You then collect the gift. It’s never paid out as cash.'
              }
            />
          )}
        </div>
        {other && <FormError error={a.error} />}
      </div>
    </Sheet>
  );
}
interface Meta {
  name: string;
  image: string;
  price: number | null;
  currency: string;
  retailer: string;
  url: string;
}
/** The way in, above the catalogue. `mine` lists what's been added while the registry is still a draft. */
export function OwnGifts({
  onAdd,
  mine = [],
  onEdit,
  onRemove,
}: {
  onAdd: (g: OwnGift) => Promise<unknown>;
  mine?: DraftItem[];
  onEdit?: (old: DraftItem, g: OwnGift) => void;
  onRemove?: (i: DraftItem) => void;
}) {
  const [url, setUrl] = useState(''),
    [form, setForm] = useState<{ g: OwnGift; note?: string; old?: DraftItem } | null>(null),
    [paste, setPaste] = useState(false),
    look = useAction();
  const read = (e: FormEvent) => {
    e.preventDefault();
    void look.run(async () => {
      const clean = /^https?:\/\//i.test(url.trim()) ? url.trim() : `https://${url.trim()}`,
        host = siteOf(url);
      if (!host) throw new ApiError(422, 'bad', NOT_LINK);
      try {
        const m = await api<Meta>('/link', { url: clean }),
          local = m.currency === 'RWF' || m.currency === 'FRW';
        setForm({
          g: newGift('external', {
            url: clean,
            name: m.name,
            image: m.image,
            price: local && m.price ? Math.round(m.price) : null,
            seller: m.retailer,
            group: false,
          }),
          note:
            local || !m.price
              ? ''
              : `The shop lists it at ${m.currency} ${m.price}. Enter roughly what that is in RWF, with delivery.`,
        });
      } catch (x) {
        if (x instanceof ApiError && x.fields.url) throw new ApiError(422, 'bad', x.fields.url);
        setForm({
          g: newGift('external', { url: clean, seller: host, group: false }),
          note: (x as ApiError).message,
        });
      }
    });
  };
  return (
    <section className="own-add" aria-labelledby="own-add">
      <div className="own-add-in">
        <div>
          <h2 id="own-add">Not in our shops?</h2>
          <p>A hoodie from the shop down the road, a football, something a friend makes.</p>
        </div>
        <div className="row">
          <Button onClick={() => setForm({ g: newGift('custom') })}>
            <Camera size={19} />
            Add your own gift
          </Button>
          {!paste && (
            <Button kind="secondary" onClick={() => setPaste(true)}>
              <Link2 size={19} />
              Paste a link
            </Button>
          )}
        </div>
        {paste && (
          <form onSubmit={read}>
            <Input
              aria-label="Product link"
              inputMode="url"
              autoCapitalize="none"
              autoFocus
              placeholder="https://"
              value={url}
              onChange={(e) => setUrl(e.target.value)}
            />
            <Button type="submit" kind="leaf" busy={look.busy} disabled={!url.trim()}>
              Add link
            </Button>
          </form>
        )}
        <FormError error={look.error} />
      </div>
      {!!mine.length && (
        <div className="own-added">
          <h3>{plural(mine.length, 'gift')} of your own</h3>
          {mine.map((i) => (
            <div className="own-row" key={i.name + i.url}>
              <Pic src={i.image} pos={i.imagePos} />
              <div>
                <strong>{i.name}</strong>
                <p className="muted small">
                  {i.price ? rwf(i.price) : 'Price not known'}
                  {i.seller && `, ${i.seller}`}
                </p>
              </div>
              <span className="row" style={{ gap: 0, flexWrap: 'nowrap' }}>
                <button
                  className="icon-btn"
                  aria-label={`Edit ${i.name}`}
                  onClick={() => setForm({ g: fromDraft(i), old: i })}
                >
                  <Pencil size={18} />
                </button>
                <button className="icon-btn" aria-label={`Remove ${i.name}`} onClick={() => onRemove?.(i)}>
                  <Trash2 size={18} />
                </button>
              </span>
            </div>
          ))}
        </div>
      )}
      {form && (
        <GiftForm
          start={form.g}
          edit={!!form.old}
          note={form.note}
          onClose={() => setForm(null)}
          onSave={async (g) => {
            if (form.old) onEdit?.(form.old, g);
            else await onAdd(g);
            setUrl('');
            setPaste(false);
          }}
        />
      )}
    </section>
  );
}
