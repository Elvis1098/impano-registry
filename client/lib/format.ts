export { num, rwf, pct } from '../../shared/domain';
const parse = (s: string) => (s.length === 10 ? new Date(`${s}T12:00:00`) : new Date(s));
export const fullDate = (s: string) => parse(s).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });
export const longDate = (s: string) => parse(s).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
export const shortDate = (s: string) => parse(s).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
export function countdown(s: string) {
  const d0 = new Date(); d0.setHours(12, 0, 0, 0); const n = Math.round((+parse(s) - +d0) / 864e5);
  return n < 0 ? null : n === 0 ? 'Today' : n === 1 ? 'Tomorrow' : n < 60 ? `${n} days to go` : `${Math.round(n / 30.4)} months to go`;
}
export function ago(s: string) {
  const m = Math.max(0, Math.round((Date.now() - +new Date(s)) / 60000));
  return m < 1 ? 'just now' : m < 60 ? `${m} min ago` : m < 1440 ? `${Math.round(m / 60)} h ago` : m < 2880 ? 'yesterday' : m < 14 * 1440 ? `${Math.floor(m / 1440)} days ago` : shortDate(s);
}
export const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
/** "3 people have", "1 person has". */
export const people = (n: number) => plural(n, 'person', 'people');
export const percent = (v: number, t: number) => (t ? (v >= t ? 100 : Math.min(99, Math.round((v / t) * 100))) : 0);
export const short = (n: number) => (n >= 1e6 ? `${+(n / 1e6).toFixed(n >= 1e7 ? 1 : 2)}M` : n >= 1e3 ? `${Math.round(n / 1e3)}k` : `${n}`);

/** A gift's name as it reads inside a sentence: "Double-door fridge, 260 L" becomes "double-door fridge". Names like Agaseke, and units, keep their capitals. */
export const inline = (name: string) => { const n = name.split(',')[0]!; return /^(Agaseke|Imigongo)\b/.test(n) || !/^[A-Z][a-z]/.test(n) ? n : n[0]!.toLowerCase() + n.slice(1); };
/** Ends a sentence once, even after a name like "Inzu & Co." */
export const stop = (s: string) => (/[.!?]$/.test(s) ? s : `${s}.`);
/** How a gift or a goal reads after "towards". */
export const towards = (x: { name: string; goal?: boolean }) => (x.goal ? `“${x.name}”` : `the ${inline(x.name)}`);
