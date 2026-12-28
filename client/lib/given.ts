/** What this device has given, started or promised, so someone without an account can find it all again. */
import { useCallback, useEffect, useState } from 'react';
import { api } from './api';
export interface Given {
  token: string;
  amount: number;
  status: string;
  preference: 'flexible' | 'specific';
  at: string;
  item: string;
  image: string;
  title: string;
  hosts: string;
  slug: string;
  question: boolean;
  now: string[];
}
export interface Unfinished {
  token: string;
  amount: number;
  holdUntil: string;
  item: string;
  itemId: string;
  slug: string;
  title: string;
  resume: string | null;
}
export interface Promised {
  token: string;
  status: 'reserved' | 'bought';
  at: string;
  item: string;
  itemId: string;
  image: string;
  imagePos: string;
  seller: string;
  slug: string;
  title: string;
  hosts: string;
}
interface All {
  gifts: Given[];
  pending: Unfinished[];
  reserved: Promised[];
}
function shelf(key: string) {
  let memory: string[] = [];
  const all = (): string[] => {
    try {
      const s = localStorage.getItem(key);
      if (s) return JSON.parse(s);
    } catch {
      /* storage may be blocked */
    }
    return memory;
  };
  return {
    all,
    keep: (token: string) => {
      memory = [token, ...all().filter((t) => t !== token)].slice(0, 60);
      try {
        localStorage.setItem(key, JSON.stringify(memory));
      } catch {
        /* kept in memory */
      }
    },
  };
}
const paid = shelf('impano:given'),
  promised = shelf('impano:reserved');
export const keepReceipt = paid.keep,
  keepReservation = promised.keep;
const NONE: All = { gifts: [], pending: [], reserved: [] };
/** `all` is undefined while loading. Doesn't ask the server anything when there is nobody to ask about. */
export function useGiven(signedIn: boolean) {
  const [all, set] = useState<All | undefined>(),
    [error, fail] = useState<any>(null);
  const reload = useCallback(async () => {
    const tokens = paid.all(),
      claims = promised.all();
    if (!tokens.length && !claims.length && !signedIn) return set(NONE);
    try {
      set(await api<All>('/given', { tokens, claims }));
      fail(null);
    } catch (x) {
      fail(x);
    }
  }, [signedIn]);
  useEffect(() => {
    void reload();
  }, [reload]);
  return { all, error, reload };
}
export const cancelPayment = (token: string) => api(`/receipts/${token}/cancel`, {});
