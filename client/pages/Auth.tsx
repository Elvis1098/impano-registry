import { type FormEvent, useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { api, useAction } from '../lib/api';
import { type Session, homeFor, useSession } from '../lib/session';
import { Button, Field, FormError, Input, Pic } from '../ui/index';
const DEMO = [['Registry owner', 'aline@impano.example'], ['Shop', 'shop@impano.example'], ['Administrator', 'admin@impano.example']] as const;
const safe = (s: string | null) => (s && /^\/(?!\/)/.test(s) ? s : null);
export function AuthFields({ mode, onDone, submit }: { mode: 'login' | 'signup'; onDone: (s: Session) => void; submit?: string }) {
  const [f, set] = useState({ name: '', login: '', password: '' }), a = useAction(), { set: setSession } = useSession(), up = (k: string) => (e: { target: { value: string } }) => set((o) => ({ ...o, [k]: e.target.value }));
  const go = (e: FormEvent) => { e.preventDefault(); void a.run(async () => { const s = await api<Session>(`/auth/${mode}`, mode === 'login' ? { login: f.login, password: f.password } : f); setSession(s); onDone(s); }); };
  return <form className="stack" onSubmit={go} noValidate>{mode === 'signup' && <Field label="Your name" error={a.field('name')}><Input value={f.name} onChange={up('name')} autoComplete="name" /></Field>}<Field label="Phone number or email" error={a.field('login')}><Input value={f.login} onChange={up('login')} autoComplete="username" autoCapitalize="none" placeholder="078 812 3456" /></Field><Field label="Password" hint={mode === 'signup' ? 'At least 8 characters' : undefined} error={a.field('password')}><Input type="password" value={f.password} onChange={up('password')} autoComplete={mode === 'signup' ? 'new-password' : 'current-password'} /></Field>{a.error && !Object.keys(a.error.fields).length && <FormError error={a.error} />}<Button type="submit" busy={a.busy} className="btn-block">{submit ?? (mode === 'signup' ? 'Create account' : 'Sign in')}</Button></form>;
}
export function AuthPage({ mode }: { mode: 'login' | 'signup' }) {
  const nav = useNavigate(), [sp] = useSearchParams(), { session, set } = useSession(), next = safe(sp.get('next')), a = useAction();
  const go = (s: Session) => nav(next ?? homeFor(s.user), { replace: true });
  useEffect(() => { if (session?.user) go(session); }, []);  // eslint-disable-line
  return <div className="auth"><div className="auth-form"><div><h1 style={{ fontSize: 46 }}>{mode === 'login' ? 'Welcome back' : 'Create your account'}</h1><AuthFields mode={mode} onDone={go} />
    <p>{mode === 'login' ? <>New here? <Link to="/create">Create a registry</Link>. You’ll make an account at the end.</> : <>Already have an account? <Link to="/login">Sign in</Link></>}</p>{mode === 'login' && <p className="muted small">Buying a gift for someone? You don’t need to sign in. Just open their link.</p>}
    {session?.demo && mode === 'login' && <div className="demo-in"><strong>Explore the demonstration as</strong><div className="row">{DEMO.map(([l, e]) => <Button key={e} kind="secondary" className="btn-s" disabled={a.busy} onClick={() => a.run(async () => { const s = await api<Session>('/auth/login', { login: e, password: 'impano-demo' }); set(s); go(s); })}>{l}</Button>)}</div><FormError error={a.error} /></div>}</div></div><div className="side"><Pic src="/img/s/home.jpg" /></div></div>;
}
