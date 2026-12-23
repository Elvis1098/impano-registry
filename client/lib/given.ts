/** Receipts opened on this device, so someone without an account can find their gifts again. */
import { useEffect, useState } from 'react';
import { api } from './api';
export interface Given { token: string; amount: number; status: string; preference: 'flexible' | 'specific'; at: string; item: string; image: string; title: string; hosts: string; slug: string; question: boolean; now: string[] }
const KEY = 'impano:given'; let memory: string[] = [];
export function receipts(): string[] { try { const s = localStorage.getItem(KEY); if (s) return JSON.parse(s); } catch { /* storage may be blocked */ } return memory; }
export function keepReceipt(token: string) { const all = [token, ...receipts().filter((t) => t !== token)].slice(0, 60); memory = all; try { localStorage.setItem(KEY, JSON.stringify(all)); } catch { /* kept in memory */ } }
/** Undefined while loading. Doesn't ask the server anything when there is nobody to ask about. */
export function useGiven(signedIn: boolean) {
  const [list, set] = useState<Given[] | undefined>(), [error, fail] = useState<any>(null), [n, again] = useState(0);
  useEffect(() => { const tokens = receipts(); if (!tokens.length && !signedIn) return set([]); let live = true; api<Given[]>('/given', { tokens }).then((x) => live && set(x), (x) => live && fail(x)); return () => { live = false; }; }, [signedIn, n]);
  return { list, error, retry: () => { fail(null); again(n + 1); } };
}
