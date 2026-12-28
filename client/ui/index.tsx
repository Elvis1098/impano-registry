/** Shared interface pieces. Anything used by two pages lives here. */
import {
  AlertCircle,
  ArrowRight,
  Check,
  Copy,
  ImagePlus,
  Info,
  Link2,
  Loader2,
  Minus,
  Plus,
  X,
} from 'lucide-react';
import {
  type ButtonHTMLAttributes,
  type InputHTMLAttributes,
  type ReactNode,
  type SelectHTMLAttributes,
  type TextareaHTMLAttributes,
  cloneElement,
  createContext,
  isValidElement,
  useCallback,
  useContext,
  useEffect,
  useId,
  useRef,
  useState,
} from 'react';
import { Link } from 'react-router';
import { CENTRE, ORDER_STATUS, type OrderStatus, num, rwf } from '../../shared/domain';
import { type ApiError, api, host, useAction } from '../lib/api';
import { copy, shrink, whatsapp } from '../lib/share';

type Kind = 'primary' | 'secondary' | 'quiet' | 'leaf' | 'danger';
export const btn = (k: Kind = 'primary', extra = '') => `btn btn-${k} ${extra}`;
export function Button({
  kind = 'primary',
  busy,
  className = '',
  children,
  ...p
}: ButtonHTMLAttributes<HTMLButtonElement> & { kind?: Kind; busy?: boolean }) {
  return (
    <button
      type="button"
      {...p}
      className={btn(kind, className)}
      disabled={p.disabled || busy}
      aria-busy={busy || undefined}
    >
      {busy && <Loader2 className="spin" size={18} aria-hidden />}
      {children}
    </button>
  );
}
export function Mark({ size = 28 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden>
      <path
        fill="currentColor"
        d="M16 1.500c.7 4 3 7 5.800 9.300 2 1.600 3.200 3.200 3.700 5H6.500c.5-1.800 1.700-3.400 3.700-5C13 8.500 15.300 5.500 16 1.500zM6 17.800h20c.7 5.300-2.600 11.500-6.300 12.200h-7.400C8.600 29.300 5.300 23.100 6 17.800z"
      />
      <path
        fill="none"
        stroke="var(--mark-cut,var(--paper))"
        strokeWidth="1.700"
        d="m6.300 24.600 3.300-3.700 3.200 3.700 3.200-3.700 3.200 3.700 3.200-3.700 3.300 3.700"
      />
    </svg>
  );
}
/** Turns a saved "x y zoom" into styles. Position and zoom share an origin, so the chosen point stays put at any size. */
export const framed = (pos?: string) => {
  if (!pos || pos === CENTRE) return undefined;
  const [x, y, z] = pos.split(' ');
  return {
    objectPosition: `${x}% ${y}%`,
    transform: z === '1' ? undefined : `scale(${z})`,
    transformOrigin: `${x}% ${y}%`,
  };
};
/** Product or cover picture. Gifts without one get the basket instead of a broken frame. */
export function Pic({
  src,
  alt = '',
  className = '',
  eager,
  pos,
}: {
  src: string;
  alt?: string;
  className?: string;
  eager?: boolean;
  pos?: string;
}) {
  const [bad, setBad] = useState(false);
  useEffect(() => setBad(false), [src]);
  if (!src || bad)
    return (
      <span
        className={`pic pic-none ${className}`}
        role={alt ? 'img' : undefined}
        aria-label={alt || undefined}
      >
        <Mark size={56} />
      </span>
    );
  return (
    <img
      className={`pic ${className}`}
      src={src.startsWith('/') ? host.asset(src) : src}
      alt={alt}
      style={framed(pos)}
      loading={eager ? 'eager' : 'lazy'}
      fetchPriority={eager ? 'high' : 'auto'}
      referrerPolicy="no-referrer"
      onError={() => setBad(true)}
    />
  );
}
/** Funding progress, drawn as a woven band. */
export function Weave({
  value,
  total,
  held = 0,
  label,
  tall,
}: {
  value: number;
  total: number;
  held?: number;
  label?: string;
  tall?: boolean;
}) {
  const p = total ? Math.min(100, (value / total) * 100) : 0,
    full = value >= total && total > 0;
  return (
    <div
      className={`weave ${full ? 'is-full' : ''} ${tall ? 'is-tall' : ''}`}
      role="progressbar"
      aria-valuemin={0}
      aria-valuemax={total}
      aria-valuenow={value}
      aria-valuetext={`${rwf(value)} of ${rwf(total)}`}
      aria-label={label ?? 'Raised so far'}
    >
      <i style={{ width: `${value > 0 ? Math.max(p, 3) : 0}%` }} />
      {held > 0 && <b style={{ width: `${Math.min(100 - p, (held / total) * 100)}%` }} />}
    </div>
  );
}
export function Raised({
  raised,
  total,
  held = 0,
  tall,
}: {
  raised: number;
  total: number;
  held?: number;
  tall?: boolean;
}) {
  return (
    <div className="raised">
      <Weave value={raised} total={total} held={held} tall={tall} />
      <p>
        <b>
          <strong>{rwf(raised)}</strong> raised
        </b>
        <span>{raised >= total ? 'Fully funded' : <>{rwf(total - raised)} to go</>}</span>
      </p>
    </div>
  );
}
const TONE: Record<string, string> = {
  delivered: 'good',
  placed: 'good',
  dispatched: 'good',
  active: 'good',
  succeeded: 'good',
  confirmed: 'good',
  resolved: 'good',
  cancelled: 'bad',
  refunded: 'mute',
  failed: 'bad',
  suspended: 'bad',
  blocked: 'bad',
  refund_due: 'warn',
  reached: 'good',
  used: 'good',
  ended: 'warn',
  paid: 'good',
  approved: 'warn',
  declined: 'bad',
  asking: 'warn',
  done: 'good',
  withdrawn: 'mute',
  waiting: 'warn',
  sent: 'good',
  agreed: 'good',
  requested: 'warn',
  pending: 'warn',
  open: 'warn',
  awaiting_retailer: 'warn',
  fully_funded: 'warn',
  hidden: 'mute',
  closed: 'mute',
  expired: 'mute',
  gift_selected: 'mute',
};
const WORDS: Record<string, string> = {
  reached: 'Target reached',
  ended: 'Deadline passed',
  used: 'Used',
  asking: 'Waiting for answers',
  refund_due: 'Refund due',
  succeeded: 'Paid',
  requested: 'To process',
  initiated: 'Started',
};
export function Status({ s, children }: { s: string; children?: ReactNode }) {
  return (
    <span className={`status t-${TONE[s] ?? 'mute'}`}>
      <i aria-hidden />
      {children ??
        ORDER_STATUS[s as OrderStatus]?.label ??
        WORDS[s] ??
        s[0]!.toUpperCase() + s.slice(1).replace(/_/g, ' ')}
    </span>
  );
}
export function Note({
  tone = 'info',
  title,
  children,
  action,
}: {
  tone?: 'info' | 'warn' | 'bad' | 'good';
  title?: string;
  children?: ReactNode;
  action?: ReactNode;
}) {
  const I = tone === 'good' ? Check : tone === 'info' ? Info : AlertCircle;
  return (
    <div className={`note n-${tone}`} role={tone === 'bad' ? 'alert' : undefined}>
      <I size={19} aria-hidden />
      <div>
        {title && <strong>{title}</strong>}
        {children && <div>{children}</div>}
      </div>
      {action}
    </div>
  );
}
export const FormError = ({ error }: { error: ApiError | null }) =>
  error && <Note tone="bad">{error.message}</Note>;
export function Empty({
  title,
  children,
  action,
  img,
}: {
  title: string;
  children?: ReactNode;
  action?: ReactNode;
  img?: string;
}) {
  return (
    <div className="empty">
      {img ? <Pic src={img} /> : <Mark size={44} />}
      <h2>{title}</h2>
      {children && <p>{children}</p>}
      {action}
    </div>
  );
}
export function Failed({ error, retry }: { error: ApiError; retry?: () => void }) {
  return (
    <Empty
      title={
        error.status === 404
          ? 'We can’t find that'
          : error.status === 0
            ? 'You’re offline'
            : 'That didn’t load'
      }
      action={
        retry && error.status !== 404 ? (
          <Button kind="secondary" onClick={retry}>
            Try again
          </Button>
        ) : (
          <Link className={btn('secondary')} to="/">
            Go to the homepage
          </Link>
        )
      }
    >
      {error.message}
    </Empty>
  );
}
export const Skeleton = ({ n = 6, kind = 'card' }: { n?: number; kind?: 'card' | 'row' }) => (
  <div className={kind === 'card' ? 'grid' : 'stack'} aria-busy aria-label="Loading">
    {Array.from({ length: n }, (_, i) => (
      <div key={i} className={`sk sk-${kind}`} />
    ))}
  </div>
);

// ---- forms -----------------------------------------------------------------
export function Field({
  label,
  hint,
  error: problem,
  optional,
  children,
  className = '',
}: {
  label: ReactNode;
  hint?: ReactNode;
  error?: string;
  optional?: boolean;
  children: ReactNode;
  className?: string;
}) {
  // An error describes the value that was sent, so it goes away as soon as that value is edited.
  const value = isValidElement(children) ? (children.props as { value?: unknown }).value : undefined,
    sent = useRef(value),
    was = useRef(problem);
  if (was.current !== problem) {
    was.current = problem;
    sent.current = value;
  }
  const error = problem && value === sent.current ? problem : undefined;
  const id = useId(),
    d = [hint && `${id}h`, error && `${id}e`].filter(Boolean).join(' ') || undefined;
  return (
    <div className={`field ${error ? 'has-error' : ''} ${className}`}>
      <label htmlFor={id}>
        {label}
        {optional && <span> (optional)</span>}
      </label>
      {hint && (
        <p className="hint" id={`${id}h`}>
          {hint}
        </p>
      )}
      {isValidElement<any>(children)
        ? cloneElement<any>(children, { id, 'aria-describedby': d, 'aria-invalid': !!error || undefined })
        : children}
      {error && (
        <p className="err" id={`${id}e`} role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
export const Input = (p: InputHTMLAttributes<HTMLInputElement>) => (
  <input {...p} className={`input ${p.className ?? ''}`} />
);
export const Textarea = (p: TextareaHTMLAttributes<HTMLTextAreaElement>) => (
  <textarea rows={3} {...p} className="input" />
);
export const Select = (p: SelectHTMLAttributes<HTMLSelectElement>) => (
  <select {...p} className={`input ${p.className ?? ''}`} />
);
export function Money({
  value,
  onValue,
  ...p
}: Omit<InputHTMLAttributes<HTMLInputElement>, 'value'> & {
  value: number | null;
  onValue: (n: number | null) => void;
}) {
  return (
    <div className="money">
      <span aria-hidden>RWF</span>
      <input
        {...p}
        className="input"
        inputMode="numeric"
        autoComplete="off"
        value={value === null ? '' : num(value)}
        onChange={(e) => {
          const d = e.target.value.replace(/\D/g, '').slice(0, 9);
          onValue(d ? Number(d) : null);
        }}
      />
    </div>
  );
}
export function Stepper({
  value,
  onValue,
  min = 1,
  max = 50,
  label = 'Quantity',
  ...p
}: {
  value: number;
  onValue: (n: number) => void;
  min?: number;
  max?: number;
  label?: string;
  id?: string;
}) {
  return (
    <div className="stepper" role="group" aria-label={label}>
      <button type="button" aria-label="Fewer" disabled={value <= min} onClick={() => onValue(value - 1)}>
        <Minus size={16} />
      </button>
      <output id={p.id} aria-live="polite">
        {value}
      </output>
      <button type="button" aria-label="More" disabled={value >= max} onClick={() => onValue(value + 1)}>
        <Plus size={16} />
      </button>
    </div>
  );
}
export function Toggle({
  checked,
  onChange,
  label,
  hint,
  disabled,
}: {
  checked: boolean;
  onChange: (v: boolean) => void;
  label: ReactNode;
  hint?: ReactNode;
  disabled?: boolean;
}) {
  return (
    <label className={`toggle ${disabled ? 'is-off' : ''}`}>
      <input
        type="checkbox"
        role="switch"
        checked={checked}
        disabled={disabled}
        onChange={(e) => onChange(e.target.checked)}
      />
      <i aria-hidden />
      <span>
        {label}
        {hint && <small>{hint}</small>}
      </span>
    </label>
  );
}
export function Choice<T extends string>({
  name,
  value,
  onValue,
  options,
  error,
}: {
  name: string;
  value: T | '';
  onValue: (v: T) => void;
  error?: string;
  options: { id: T; label: ReactNode; hint?: ReactNode }[];
}) {
  const id = useId();
  return (
    <>
      <div
        className={`choices ${error ? 'has-error' : ''}`}
        role="radiogroup"
        aria-label={name}
        aria-describedby={error && id}
      >
        {options.map((o) => (
          <label key={o.id} className={o.id === value ? 'is-on' : ''}>
            <input
              type="radio"
              name={name}
              checked={o.id === value}
              aria-invalid={!!error || undefined}
              onChange={() => onValue(o.id)}
            />
            <i aria-hidden />
            <span>
              <strong>{o.label}</strong>
              {o.hint && <small>{o.hint}</small>}
            </span>
          </label>
        ))}
      </div>
      {error && (
        <p className="err" id={id} role="alert">
          {error}
        </p>
      )}
    </>
  );
}
export function Tabs<T extends string>({
  value,
  onValue,
  tabs,
  label,
}: {
  value: T;
  onValue: (v: T) => void;
  tabs: { id: T; label: string; count?: number }[];
  label: string;
}) {
  const bar = useRef<HTMLElement>(null);
  useEffect(() => {
    const a = bar.current?.querySelector<HTMLElement>('[aria-current]');
    if (a) bar.current!.scrollLeft = a.offsetLeft - 60;
  }, [value]);
  return (
    <nav ref={bar} className="tabs" aria-label={label}>
      {tabs.map((t) => (
        <button
          key={t.id}
          type="button"
          aria-current={t.id === value ? 'page' : undefined}
          onClick={() => onValue(t.id)}
        >
          {t.label}
          {!!t.count && <span>{t.count}</span>}
        </button>
      ))}
    </nav>
  );
}
export function PhotoInput({
  value,
  onValue,
  endpoint,
  label = 'Add a photo',
}: {
  value: string;
  onValue: (v: string) => void;
  endpoint: string | null;
  label?: string;
}) {
  const a = useAction(),
    ref = useRef<HTMLInputElement>(null);
  const pick = (f?: File) =>
    f &&
    a.run(async () => {
      let d: string;
      try {
        d = await shrink(f);
      } catch {
        throw Object.assign(new Error(), { code: 'x' });
      }
      onValue(endpoint ? (await api<{ url: string }>(endpoint, { image: d })).url : d);
    });
  return (
    <div className="photo-in">
      {value && <Pic src={value} />}
      <input
        ref={ref}
        type="file"
        accept="image/*"
        hidden
        onChange={(e) => {
          void pick(e.target.files?.[0]);
          e.target.value = '';
        }}
      />
      <Button kind="secondary" busy={a.busy} onClick={() => ref.current?.click()}>
        {!a.busy && <ImagePlus size={18} />}
        {value ? 'Change photo' : label}
      </Button>
      {a.error && (
        <p className="err" role="alert">
          {a.error.code === 'client'
            ? 'That file couldn’t be opened as a photo. Try a JPG or PNG.'
            : a.error.message}
        </p>
      )}
    </div>
  );
}

// ---- overlays --------------------------------------------------------------
/** A native dialog: centred on desktop, a bottom sheet on phones. Focus and Escape come from the browser. */
export function Sheet({
  title,
  onClose,
  children,
  wide,
  foot,
}: {
  title: ReactNode;
  onClose: () => void;
  children: ReactNode;
  wide?: boolean;
  foot?: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null),
    id = useId();
  useEffect(() => {
    const d = ref.current!;
    if (!d.open) d.showModal();
    document.documentElement.classList.add('is-locked');
    return () => {
      d.close();
      if (!document.querySelector('dialog[open]')) document.documentElement.classList.remove('is-locked');
    };
  }, []);
  return (
    <dialog
      ref={ref}
      className={`sheet ${wide ? 'is-wide' : ''}`}
      aria-labelledby={id}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onMouseDown={(e) => {
        if (e.target === ref.current) onClose();
      }}
    >
      <div className="sheet-in">
        <header>
          <h2 id={id}>{title}</h2>
          <button type="button" className="icon-btn" aria-label="Close" onClick={onClose}>
            <X size={20} />
          </button>
        </header>
        <div className="sheet-body">{children}</div>
        {foot && <footer>{foot}</footer>}
      </div>
    </dialog>
  );
}
export function Confirm({
  title,
  children,
  yes,
  danger,
  onYes,
  onClose,
  busy,
  error,
}: {
  title: string;
  children: ReactNode;
  yes: string;
  danger?: boolean;
  onYes: () => void;
  onClose: () => void;
  busy?: boolean;
  error?: ApiError | null;
}) {
  return (
    <Sheet
      title={title}
      onClose={onClose}
      foot={
        <>
          <Button kind="quiet" onClick={onClose}>
            Not now
          </Button>
          <Button kind={danger ? 'danger' : 'primary'} busy={busy} onClick={onYes}>
            {yes}
          </Button>
        </>
      }
    >
      <div className="stack">
        {children}
        <FormError error={error ?? null} />
      </div>
    </Sheet>
  );
}
const ToastCtx = createContext<(m: string) => void>(() => {});
export const useToast = () => useContext(ToastCtx);
export function Toasts({ children }: { children: ReactNode }) {
  const [m, set] = useState<{ t: string; k: number } | null>(null);
  const say = useCallback((t: string) => set({ t, k: Date.now() }), []);
  useEffect(() => {
    if (!m) return;
    const h = setTimeout(() => set(null), 3600);
    return () => clearTimeout(h);
  }, [m]);
  return (
    <ToastCtx.Provider value={say}>
      {children}
      <div className="toasts" role="status">
        {m && (
          <p key={m.k}>
            <Check size={17} aria-hidden />
            {m.t}
          </p>
        )}
      </div>
    </ToastCtx.Provider>
  );
}
export function WhatsAppIcon({ size = 19 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden>
      <path d="M12 2a10 10 0 0 0-8.600 15L2 22l5.200-1.400A10 10 0 1 0 12 2zm0 18.200c-1.600 0-3-.4-4.300-1.200l-.3-.2-3.100.8.8-3-.2-.3A8.200 8.200 0 1 1 12 20.200zm4.500-6.100c-.2-.1-1.500-.7-1.700-.8-.2-.1-.4-.1-.6.1l-.8 1c-.1.200-.3.200-.5.1a6.700 6.700 0 0 1-3.300-2.900c-.2-.4.200-.4.700-1.300.1-.2 0-.3 0-.4l-.8-1.800c-.2-.5-.4-.4-.6-.4h-.5a1 1 0 0 0-.7.300c-.3.300-.9.900-.9 2.200s.9 2.500 1.100 2.700c.1.200 1.800 2.800 4.400 3.900 1.600.7 2.300.8 3.100.6.500-.1 1.500-.6 1.700-1.200.2-.6.2-1.100.200-1.200-.1-.1-.3-.2-.5-.3z" />
    </svg>
  );
}
export function ShareButtons({
  text,
  url,
  onShare,
  compact,
}: {
  text: string;
  url: string;
  onShare?: () => void;
  compact?: boolean;
}) {
  const say = useToast();
  return (
    <div className="share-btns">
      <a
        className={btn('leaf')}
        href={whatsapp(`${text}\n${url}`)}
        target="_blank"
        rel="noopener noreferrer"
        onClick={onShare}
      >
        <WhatsAppIcon />
        {compact ? 'WhatsApp' : 'Share on WhatsApp'}
      </a>
      <Button
        kind="secondary"
        onClick={async () => {
          const ok = await copy(url);
          say(ok ? 'Link copied' : 'Copying is blocked here. Select the link instead.');
          if (ok) onShare?.();
        }}
      >
        <Link2 size={18} />
        Copy link
      </Button>
    </div>
  );
}
export function CopyText({ value, label }: { value: string; label: string }) {
  const say = useToast();
  return (
    <button
      type="button"
      className="icon-btn"
      aria-label={label}
      onClick={async () => say((await copy(value)) ? 'Copied' : 'Copying is blocked here')}
    >
      <Copy size={17} />
    </button>
  );
}
export const More = ({ to, children }: { to: string; children: ReactNode }) => (
  <Link className="more" to={to}>
    {children}
    <ArrowRight size={17} aria-hidden />
  </Link>
);
export const TestTag = () => <span className="test-tag">Test payments</span>;
