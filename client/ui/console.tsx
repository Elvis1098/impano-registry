/** Working surfaces for shops and administrators: denser than the public site, same materials. */
import { LogOut } from 'lucide-react';
import { type ReactNode, useLayoutEffect, useRef, useState } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router';
import { short } from '../lib/format';
import { useSession } from '../lib/session';
import { Note } from './index';
import { DemoBar, Logo, Notifications } from './Layout';
export interface NavItem {
  to: string;
  label: string;
  icon: ReactNode;
  count?: number;
}
export function Console({
  items,
  admin,
  children,
}: {
  items: NavItem[];
  admin?: boolean;
  children?: ReactNode;
}) {
  const { session, signOut } = useSession(),
    nav = useNavigate(),
    at = useLocation().pathname,
    bar = useRef<HTMLElement>(null);
  // On phones the sections scroll sideways; keep the current one in view.
  useLayoutEffect(() => {
    const a = bar.current?.querySelector<HTMLElement>('.active');
    if (a) bar.current!.scrollLeft = a.offsetLeft - 60;
  }, [at]);
  return (
    <>
      <DemoBar />
      <div className="con">
        <aside className={`con-nav ${admin ? 'is-admin' : ''}`}>
          <Logo />
          <nav ref={bar} aria-label={admin ? 'Administration' : 'Shop'}>
            {items.map((i) => (
              <NavLink key={i.to} to={i.to} end={i.to === '/retailer' || i.to === '/admin'}>
                {i.icon}
                {i.label}
                {!!i.count && <b>{i.count}</b>}
              </NavLink>
            ))}
          </nav>
          <div className="who">
            <span>{session?.user?.name}</span>
            <div style={{ display: 'flex' }}>
              <Notifications />
              <button
                className="icon-btn"
                aria-label="Sign out"
                onClick={() => {
                  nav('/');
                  void signOut();
                }}
              >
                <LogOut size={19} />
              </button>
            </div>
          </div>
        </aside>
        <main className="con-main" id="main">
          {children ?? <Outlet />}
        </main>
      </div>
    </>
  );
}
export interface Col<T> {
  h: string;
  r?: boolean;
  lead?: boolean;
  act?: boolean;
  /** Left out for a column that's only in the spreadsheet. */ v?: (x: T) => ReactNode;
  csv?: (x: T) => string | number;
}
export function Table<T extends { id?: string }>({
  cols: every,
  rows,
  empty,
}: {
  cols: Col<T>[];
  rows: T[];
  empty: string;
}) {
  const cols = every.filter((c) => c.v);
  if (!rows.length) return <Note>{empty}</Note>;
  return (
    <div className="tbl">
      <table>
        <thead>
          <tr>
            {cols.map((c, i) => (
              <th key={i} className={c.r ? 'r' : ''}>
                {c.h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((x, i) => (
            <tr key={x.id ?? i}>
              {cols.map((c, j) => (
                <td
                  key={j}
                  data-l={c.h}
                  className={`${c.r ? 'r' : ''} ${c.lead ? 'lead-cell' : ''} ${c.act ? 'act' : ''}`}
                >
                  <div>{c.v!(x)}</div>
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
export const toCsv = <T,>(cols: Col<T>[], rows: T[]) => {
  const q = (v: string | number) => {
    let s = String(v ?? '');
    if (/^[=+\-@\t\r]/.test(s) && typeof v !== 'number') s = `'${s}`;
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const use = cols.filter((c) => c.csv);
  return [use.map((c) => q(c.h)).join(','), ...rows.map((x) => use.map((c) => q(c.csv!(x))).join(','))].join(
    '\n',
  );
};
export function parseCsv(t: string): string[][] {
  const out: string[][] = [[]];
  let cell = '',
    quoted = false;
  const sep =
    (t.split('\n')[0]!.match(/;/g)?.length ?? 0) > (t.split('\n')[0]!.match(/,/g)?.length ?? 0) ? ';' : ',';
  for (let i = 0; i < t.length; i++) {
    const c = t[i]!;
    if (quoted) {
      if (c === '"') {
        if (t[i + 1] === '"') {
          cell += '"';
          i++;
        } else quoted = false;
      } else cell += c;
    } else if (c === '"') quoted = true;
    else if (c === sep) {
      out.at(-1)!.push(cell);
      cell = '';
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && t[i + 1] === '\n') i++;
      out.at(-1)!.push(cell);
      cell = '';
      out.push([]);
    } else cell += c;
  }
  out.at(-1)!.push(cell);
  return out.map((r) => r.map((c) => c.trim())).filter((r) => r.some(Boolean));
}
const nice = (n: number) => {
  const p = 10 ** Math.floor(Math.log10(n || 1)),
    k = n / p;
  return (k <= 1 ? 1 : k <= 2 ? 2 : k <= 2.5 ? 2.5 : k <= 5 ? 5 : 10) * p;
};
/** One series over time. Exact values on hover, focus and in the table beneath. */
export function Bars({
  data,
  fmt,
  title,
}: {
  data: { label: string; value: number }[];
  fmt: (n: number) => string;
  title: string;
}) {
  const ref = useRef<HTMLDivElement>(null),
    [w, setW] = useState(600),
    [on, set] = useState<number | null>(null),
    H = 210,
    L = 44,
    B = 26,
    T = 18;
  useLayoutEffect(() => {
    const ro = new ResizeObserver(([e]) => setW(Math.max(240, e!.contentRect.width)));
    ro.observe(ref.current!);
    return () => ro.disconnect();
  }, []);
  const max = nice(Math.max(1, ...data.map((d) => d.value))),
    y = (v: number) => T + (H - T - B) * (1 - v / max),
    step = (w - L) / data.length,
    bw = Math.min(38, step * 0.62),
    skip = Math.ceil(54 / step),
    best = data.reduce((m, d, i) => (d.value > data[m]!.value ? i : m), 0);
  return (
    <div className="chart" ref={ref} onPointerLeave={() => set(null)}>
      <svg
        height={H}
        viewBox={`0 0 ${w} ${H}`}
        role="img"
        aria-label={`${title}: ${data.map((d) => `${d.label} ${fmt(d.value)}`).join(', ')}`}
      >
        {[0, max / 2, max].map((v) => (
          <g key={v}>
            <line x1={L} x2={w} y1={y(v)} y2={y(v)} stroke={v ? '#ece2d9' : '#8f7f75'} />
            <text x={L - 8} y={y(v) + 4} textAnchor="end">
              {short(v)}
            </text>
          </g>
        ))}
        {data.map((d, i) => {
          const x = L + step * i + (step - bw) / 2,
            h = y(0) - y(d.value);
          return (
            <g key={i} onPointerEnter={() => set(i)}>
              <rect x={L + step * i} y={T} width={step} height={H - T - B} fill="transparent" />
              {h > 0 && (
                <path
                  d={`M${x} ${y(0)}V${y(d.value) + Math.min(4, h)}q0-${Math.min(4, h)} 4-${Math.min(4, h)}h${bw - 8}q4 0 4 ${Math.min(4, h)}V${y(0)}z`}
                  fill={on === i ? '#4c1420' : '#8a3646'}
                />
              )}
              {i === best && d.value > 0 && on === null && (
                <text
                  x={x + bw / 2}
                  y={y(d.value) - 6}
                  textAnchor="middle"
                  style={{ fontWeight: 650, fill: 'var(--ink)' }}
                >
                  {short(d.value)}
                </text>
              )}
              {i % skip === 0 && (
                <text x={x + bw / 2} y={H - 6} textAnchor="middle">
                  {d.label}
                </text>
              )}
            </g>
          );
        })}
      </svg>
      {on !== null && (
        <div
          className="tip"
          style={{ left: Math.min(w - 70, Math.max(70, L + step * (on + 0.5))), top: y(data[on]!.value) }}
        >
          {fmt(data[on]!.value)}, week to {data[on]!.label}
        </div>
      )}
      <details className="small muted" style={{ marginTop: 6 }}>
        <summary>Show as a table</summary>
        <table>
          <thead>
            <tr>
              <th>Week to</th>
              <th className="r">{title}</th>
            </tr>
          </thead>
          <tbody>
            {data.map((d) => (
              <tr key={d.label}>
                <td>{d.label}</td>
                <td className="r">{fmt(d.value)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </div>
  );
}
export function HBars({
  data,
  fmt,
}: {
  data: { label: string; value: number; note?: string }[];
  fmt: (n: number) => string;
}) {
  const m = Math.max(1, ...data.map((d) => d.value));
  return (
    <ul className="hbars">
      {data.map((d) => (
        <li key={d.label}>
          <span>{d.label}</span>
          <span>
            <strong>{fmt(d.value)}</strong>
            {d.note && <span className="muted"> {d.note}</span>}
          </span>
          <i style={{ width: `${(d.value / m) * 100}%` }} />
        </li>
      ))}
    </ul>
  );
}
