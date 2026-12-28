import { type FormEvent, useEffect, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router';
import { api, useAction } from '../lib/api';
import { type Session, homeFor, useSession } from '../lib/session';
import { Button, Field, FormError, Input, Pic } from '../ui/index';
const DEMO = [
  ['Registry owner', 'aline@impano.example'],
  ['Shop', 'shop@impano.example'],
  ['Administrator', 'admin@impano.example'],
] as const;
const safe = (s: string | null) => (s && /^\/(?!\/)/.test(s) ? s : null);
/** With `id`, the button lives somewhere else on the page and submits this form by its id. */
export function AuthFields({
  mode,
  onDone,
  id,
}: {
  mode: 'login' | 'signup';
  onDone: (s: Session) => void;
  id?: string;
}) {
  const [f, set] = useState({ name: '', login: '', password: '' }),
    a = useAction(),
    { set: setSession } = useSession(),
    up = (k: string) => (e: { target: { value: string } }) => set((o) => ({ ...o, [k]: e.target.value }));
  const go = (e: FormEvent) => {
    e.preventDefault();
    void a.run(async () => {
      const s = await api<Session>(
        `/auth/${mode}`,
        mode === 'login' ? { login: f.login, password: f.password } : f,
      );
      setSession(s);
      onDone(s);
    });
  };
  return (
    <form id={id} className="stack" onSubmit={go} noValidate>
      {mode === 'signup' && (
        <Field label="Your name" error={a.field('name')}>
          <Input value={f.name} onChange={up('name')} autoComplete="name" />
        </Field>
      )}
      <Field label="Phone number or email" error={a.field('login')}>
        <Input
          value={f.login}
          onChange={up('login')}
          autoComplete="username"
          autoCapitalize="none"
          placeholder="078 812 3456"
        />
      </Field>
      <Field
        label="Password"
        hint={mode === 'signup' ? 'At least 8 characters' : undefined}
        error={a.field('password')}
      >
        <Input
          type="password"
          value={f.password}
          onChange={up('password')}
          autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
        />
      </Field>
      {a.error && !Object.keys(a.error.fields).length && <FormError error={a.error} />}
      {!id && (
        <Button type="submit" busy={a.busy} className="btn-block">
          {mode === 'signup' ? 'Create account' : 'Sign in'}
        </Button>
      )}
    </form>
  );
}
/** There's no automatic text or email yet, so a person checks each request and sends the link to the contact already on the account. */
export function Recover() {
  const [login, set] = useState(''),
    [sent, setSent] = useState(false),
    a = useAction();
  return (
    <div className="wrap narrow page stack">
      {sent ? (
        <>
          <h1>We’re on it</h1>
          <p className="lead">
            If there’s an account for {login}, someone from our team will send a link to that number or
            address. It lets you choose a new password, and works for one day.
          </p>
          <p className="muted">We’ll never ask you for your password or a payment PIN.</p>
          <p>
            <Link className="link" to="/login">
              Back to sign in
            </Link>
          </p>
        </>
      ) : (
        <form
          className="stack"
          noValidate
          onSubmit={(e) => {
            e.preventDefault();
            void a.run(async () => {
              await api('/auth/recover', { login });
              setSent(true);
            });
          }}
        >
          <h1>Can’t sign in?</h1>
          <p className="lead">
            Tell us the phone number or email you signed up with. A person on our team will send you a link to
            choose a new password.
          </p>
          <Field label="Phone number or email" error={a.field('login')}>
            <Input
              value={login}
              onChange={(e) => set(e.target.value)}
              autoComplete="username"
              autoCapitalize="none"
              placeholder="078 812 3456"
            />
          </Field>
          {a.error && !a.error.fields.login && <FormError error={a.error} />}
          <p className="row">
            <Button type="submit" busy={a.busy}>
              Ask for a link
            </Button>
            <Link className="link" to="/login">
              Back to sign in
            </Link>
          </p>
        </form>
      )}
    </div>
  );
}
export function Reset() {
  const { token = '' } = useParams(),
    [password, set] = useState(''),
    a = useAction(),
    nav = useNavigate(),
    { set: setSession } = useSession();
  return (
    <form
      className="wrap narrow page stack"
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        void a.run(async () => {
          const s = await api<Session>('/auth/reset', { token, password });
          setSession(s);
          nav(homeFor(s.user), { replace: true });
        });
      }}
    >
      <h1>Choose a new password</h1>
      <p className="lead">You’ll be signed in here, and signed out everywhere else.</p>
      <Field label="New password" hint="At least 8 characters" error={a.field('password')}>
        <Input
          type="password"
          value={password}
          onChange={(e) => set(e.target.value)}
          autoComplete="new-password"
        />
      </Field>
      {a.error && !a.error.fields.password && (
        <>
          <FormError error={a.error} />
          <p>
            <Link className="link" to="/recover">
              Ask for a new link
            </Link>
          </p>
        </>
      )}
      <p>
        <Button type="submit" busy={a.busy}>
          Save and sign in
        </Button>
      </p>
    </form>
  );
}
export function AuthPage({ mode }: { mode: 'login' | 'signup' }) {
  const nav = useNavigate(),
    [sp] = useSearchParams(),
    { session, set } = useSession(),
    next = safe(sp.get('next')),
    a = useAction();
  const go = (s: Session) => nav(next ?? homeFor(s.user), { replace: true });
  useEffect(() => {
    if (session?.user) go(session);
  }, []); // eslint-disable-line
  return (
    <div className="auth">
      <div className="auth-form">
        <div>
          <h1 style={{ fontSize: 46 }}>{mode === 'login' ? 'Welcome back' : 'Create your account'}</h1>
          <AuthFields mode={mode} onDone={go} />
          {mode === 'login' && (
            <p>
              <Link className="link" to="/recover">
                Can’t sign in?
              </Link>
            </p>
          )}
          <p>
            {mode === 'login' ? (
              <>
                New here? <Link to="/create">Create a registry</Link>. You’ll make an account at the end.
              </>
            ) : (
              <>
                Already have an account? <Link to="/login">Sign in</Link>
              </>
            )}
          </p>
          {mode === 'login' && (
            <p className="muted small">
              Buying a gift for someone? You don’t need to sign in. Just open their link.
            </p>
          )}
          {session?.demo && mode === 'login' && (
            <div className="demo-in">
              <strong>Explore the demonstration as</strong>
              <div className="row">
                {DEMO.map(([l, e]) => (
                  <Button
                    key={e}
                    kind="secondary"
                    className="btn-s"
                    disabled={a.busy}
                    onClick={() =>
                      a.run(async () => {
                        const s = await api<Session>('/auth/login', { login: e, password: 'impano-demo' });
                        set(s);
                        go(s);
                      })
                    }
                  >
                    {l}
                  </Button>
                ))}
              </div>
              <FormError error={a.error} />
            </div>
          )}
        </div>
      </div>
      <div className="side">
        <Pic src="/img/s/home.jpg" />
      </div>
    </div>
  );
}
