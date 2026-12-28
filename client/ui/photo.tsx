/** Choosing, replacing and framing a picture. Used for registry covers, goal photos and profile photos. */
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp, ImagePlus, Trash2 } from 'lucide-react';
import { type KeyboardEvent, type PointerEvent, type ReactNode, useRef, useState } from 'react';
import { CENTRE, PICTURES } from '../../shared/domain';
import { api, useAction, useLoad } from '../lib/api';
import { shrink } from '../lib/share';
import { Button, Pic, Sheet } from './index';
export interface Photo {
  src: string;
  pos: string;
}
const clamp = (n: number, a = 0, b = 100) => Math.min(b, Math.max(a, n)),
  tidy = (n: number) => +n.toFixed(1);
/** `usual` is the picture used when none is chosen. `signedIn` uploads straight away; otherwise the photo waits on this device. */
export function PhotoEditor({
  title,
  value,
  usual,
  ratio = '8/5',
  round,
  signedIn,
  gallery = true,
  caption,
  onSave,
  onClose,
}: {
  title: string;
  value: Photo;
  usual: string;
  ratio?: string;
  round?: boolean;
  signedIn: boolean;
  gallery?: boolean;
  caption?: (p: Photo) => ReactNode;
  onSave: (p: Photo) => void | Promise<unknown>;
  onClose: () => void;
}) {
  const [src, setSrc] = useState(value.src === usual ? '' : value.src),
    [[x, y, z], setAt] = useState(() => value.pos.split(' ').map(Number) as [number, number, number]);
  const up = useAction(),
    save = useAction(),
    file = useRef<HTMLInputElement>(null),
    box = useRef<HTMLDivElement>(null),
    from = useRef<{ x: number; y: number; px: number; py: number } | null>(null);
  const own = useLoad<string[]>(signedIn && gallery ? '/me/photos' : null),
    shown = src || usual,
    pos = src ? `${tidy(x)} ${tidy(y)} ${tidy(z)}` : CENTRE;
  // People stand in the upper part of a tall photo, so centring one cuts off their heads.
  const take = (s: string, own = false) => {
    setSrc(s === usual ? '' : s);
    setAt([50, own && (usual || round) ? 22 : 50, 1]);
  };
  const pick = (f?: File) =>
    f &&
    up.run(async () => {
      let d = '';
      try {
        d = await shrink(f);
      } catch {
        throw new Error('not a photo');
      }
      take(signedIn ? (await api<{ url: string }>('/me/uploads', { image: d })).url : d, true);
      if (signedIn && gallery) await own.reload();
    });
  // How far the picture extends past its frame, so that it follows the finger exactly.
  const spare = () => {
    const b = box.current!.getBoundingClientRect(),
      im = box.current!.querySelector('img');
    if (!im?.naturalWidth) return { w: 0, h: 0 };
    const k = Math.max(b.width / im.naturalWidth, b.height / im.naturalHeight) * z;
    return { w: im.naturalWidth * k - b.width, h: im.naturalHeight * k - b.height };
  };
  const down = (e: PointerEvent) => {
    if (!src) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    from.current = { x: e.clientX, y: e.clientY, px: x, py: y };
  };
  const move = (e: PointerEvent) => {
    const f = from.current;
    if (!f) return;
    const s = spare();
    setAt([
      s.w > 1 ? clamp(f.px - ((e.clientX - f.x) / s.w) * 100) : f.px,
      s.h > 1 ? clamp(f.py - ((e.clientY - f.y) / s.h) * 100) : f.py,
      z,
    ]);
  };
  const nudge = (dx: number, dy: number) => setAt([clamp(x + dx), clamp(y + dy), z]);
  const keys = (e: KeyboardEvent) => {
    const d = { ArrowLeft: [-5, 0], ArrowRight: [5, 0], ArrowUp: [0, -5], ArrowDown: [0, 5] }[e.key];
    if (d && src) {
      e.preventDefault();
      nudge(d[0]!, d[1]!);
    }
  };
  const choices = [...new Set([...(own.data ?? []), ...(gallery ? [usual, ...PICTURES] : [])])];
  return (
    <Sheet
      title={title}
      wide={gallery}
      onClose={onClose}
      foot={
        <>
          <Button kind="quiet" onClick={onClose}>
            Cancel
          </Button>
          <Button
            busy={save.busy}
            disabled={up.busy}
            onClick={() =>
              save.run(async () => {
                await onSave({ src, pos });
                onClose();
              })
            }
          >
            Use this photo
          </Button>
        </>
      }
    >
      <div className={gallery ? 'framer' : 'stack'}>
        <div className="stack">
          <div className="framing">
            <div
              ref={box}
              className={`frame ${src ? 'can-move' : ''} ${round ? 'is-round' : ''}`}
              style={{ aspectRatio: ratio }}
              tabIndex={src ? 0 : undefined}
              role="group"
              aria-label={src ? 'Photo position. Drag it, or use the arrow keys.' : 'Photo'}
              onPointerDown={down}
              onPointerMove={move}
              onPointerUp={() => (from.current = null)}
              onPointerCancel={() => (from.current = null)}
              onKeyDown={keys}
            >
              <Pic src={shown} pos={pos} eager />
            </div>
            {caption?.({ src: shown, pos })}
          </div>
          {src ? (
            <div className="frame-tools">
              <label className="zoom">
                <span>Zoom</span>
                <input
                  type="range"
                  min={1}
                  max={3}
                  step={0.1}
                  value={z}
                  onChange={(e) => setAt([x, y, Number(e.target.value)])}
                />
              </label>
              <div className="row" style={{ gap: 0 }} role="group" aria-label="Move the photo">
                {(
                  [
                    ['left', -8, 0, ArrowLeft],
                    ['right', 8, 0, ArrowRight],
                    ['up', 0, -8, ArrowUp],
                    ['down', 0, 8, ArrowDown],
                  ] as const
                ).map(([n, dx, dy, I]) => (
                  <button
                    key={n}
                    type="button"
                    className="icon-btn"
                    aria-label={`Show more of the ${{ left: 'left', right: 'right', up: 'top', down: 'bottom' }[n]}`}
                    onClick={() => nudge(dx, dy)}
                  >
                    <I size={18} />
                  </button>
                ))}
              </div>
            </div>
          ) : (
            gallery && (
              <p className="muted small">
                This picture suits the occasion. Your own photo will feel more like you.
              </p>
            )
          )}
          <input
            ref={file}
            type="file"
            accept="image/*"
            hidden
            onChange={(e) => {
              void pick(e.target.files?.[0]);
              e.target.value = '';
            }}
          />
          {src && (
            <p className="muted small">
              Drag the photo to choose what shows. Guests can see it a little taller on a phone.
            </p>
          )}
          <div className="row">
            <Button kind={src ? 'secondary' : 'leaf'} busy={up.busy} onClick={() => file.current?.click()}>
              {!up.busy && <ImagePlus size={18} />}
              {src ? 'Upload another' : 'Upload a photo'}
            </Button>
            {src && (
              <Button kind="quiet" onClick={() => take('')}>
                <Trash2 size={17} />
                Remove photo
              </Button>
            )}
          </div>
          {up.error && (
            <p className="err" role="alert">
              {up.error.code === 'client'
                ? 'That file couldn’t be opened as a photo. Try a JPG or PNG.'
                : up.error.message}
            </p>
          )}
          {save.error && (
            <p className="err" role="alert">
              {save.error.message}
            </p>
          )}
        </div>
        {gallery && (
          <div className="stack-s">
            <h3>{own.data?.length ? 'Your photos and ours' : 'Or choose one of ours'}</h3>
            <div className="thumbs">
              {choices.map((p, i) => (
                <button
                  key={p}
                  type="button"
                  aria-label={`${own.data?.includes(p) ? 'Your photo' : 'Picture'} ${i + 1}`}
                  aria-pressed={p === shown}
                  onClick={() => take(p, own.data?.includes(p))}
                >
                  <Pic src={p} />
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
    </Sheet>
  );
}
/** The compact form control: shows the current picture and opens the editor. */
export function PhotoField({
  label,
  hint,
  value,
  usual,
  onChange,
  signedIn,
  ratio,
  caption,
  bare,
}: {
  bare?: boolean;
  label: string;
  hint?: string;
  value: Photo;
  usual: string;
  onChange: (p: Photo) => void | Promise<unknown>;
  signedIn: boolean;
  ratio?: string;
  caption?: (p: Photo) => ReactNode;
}) {
  const [open, set] = useState(false),
    src = value.src || usual;
  return (
    <div className="field">
      {!bare && <span className="field-name">{label}</span>}
      {hint && <p className="hint">{hint}</p>}
      <button type="button" className="photo-field" onClick={() => set(true)}>
        <Pic src={src} pos={value.src ? value.pos : CENTRE} />
        <span>
          <ImagePlus size={17} />
          {value.src && value.src !== usual ? 'Change or move photo' : 'Add a photo'}
        </span>
      </button>
      {open && (
        <PhotoEditor
          title={label}
          value={{ src: value.src, pos: value.src ? value.pos : CENTRE }}
          usual={usual}
          ratio={ratio}
          signedIn={signedIn}
          caption={caption}
          onSave={onChange}
          onClose={() => set(false)}
        />
      )}
    </div>
  );
}
export function Avatar({ photo, name, size = 44 }: { photo: string; name: string; size?: number }) {
  return (
    <span className="avatar" style={{ width: size, height: size, fontSize: size * 0.42 }}>
      {photo ? <Pic src={photo} /> : <b aria-hidden>{name[0]?.toUpperCase()}</b>}
    </span>
  );
}
