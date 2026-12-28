import { type ReactNode, createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { api } from './api';
export interface SessionUser {
  id: string;
  name: string;
  role: 'customer' | 'retailer' | 'admin';
  email: string | null;
  phone: string | null;
  photo: string;
}
export interface Session {
  user: SessionUser | null;
  unread: number;
  demo: boolean;
  testPayments: boolean;
}
const Ctx = createContext<{
  session: Session | null;
  set(s: Session): void;
  refresh(): Promise<void>;
  signOut(): Promise<void>;
}>(null!);
export const useSession = () => useContext(Ctx);
export const homeFor = (u: SessionUser | null) =>
  u?.role === 'admin' ? '/admin' : u?.role === 'retailer' ? '/retailer' : '/me';
export function SessionProvider({ children }: { children: ReactNode }) {
  const [session, set] = useState<Session | null>(null);
  const refresh = useCallback(async () => {
    try {
      set(await api<Session>('/auth/session'));
    } catch {
      set((s) => s ?? { user: null, unread: 0, demo: false, testPayments: false });
    }
  }, []);
  useEffect(() => {
    void refresh();
  }, [refresh]);
  const signOut = useCallback(async () => {
    await api('/auth/logout', {});
    await refresh();
  }, [refresh]);
  return (
    <Ctx.Provider value={useMemo(() => ({ session, set, refresh, signOut }), [session, refresh, signOut])}>
      {children}
    </Ctx.Provider>
  );
}
