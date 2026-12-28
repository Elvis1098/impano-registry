import { Bell, Menu, Plus } from 'lucide-react';
import { type CSSProperties, type ReactNode, Suspense, useEffect, useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router';
import { BRAND } from '../../shared/brand';
import { OCCASIONS } from '../../shared/domain';
import { api, host, useLoad } from '../lib/api';
import { ago } from '../lib/format';
import { homeFor, useSession } from '../lib/session';
import { Button, Mark, Sheet, Skeleton, btn } from './index';

export const Logo = ({ to = '/' }: { to?: string }) => (
  <Link to={to} className="logo" aria-label={`${BRAND.name} home`}>
    <Mark />
    {BRAND.name}
  </Link>
);
export function DemoBar() {
  const { session } = useSession();
  if (!session?.demo) return null;
  return (
    <div className="demo-bar" role="region" aria-label="About this demonstration">
      <div className="wrap">
        <p>
          Demonstration with invented people, shops and prices. No real money moves.
          {host.preview && ' What you create stays in your browser.'}
        </p>
        {host.reset && (
          <button className="link" onClick={() => void host.reset!()}>
            Reset demo
          </button>
        )}
      </div>
    </div>
  );
}
export function Notifications() {
  const { session, refresh } = useSession(),
    [open, set] = useState(false),
    nav = useNavigate();
  const { data } = useLoad<any[]>(open ? '/auth/notifications' : null);
  const show = async () => {
    set(true);
  };
  const close = async () => {
    set(false);
    await api('/auth/notifications/read', {}).catch(() => {});
    await refresh();
  };
  return (
    <>
      <button
        className="icon-btn"
        onClick={show}
        aria-label={`Notifications${session?.unread ? `, ${session.unread} new` : ''}`}
      >
        <Bell size={20} />
        {!!session?.unread && <span className="dot">{session.unread > 9 ? '9+' : session.unread}</span>}
      </button>
      {open && (
        <Sheet title="Notifications" onClose={close}>
          {!data ? (
            <Skeleton n={3} kind="row" />
          ) : !data.length ? (
            <p className="muted">Nothing yet. We’ll tell you here when something happens.</p>
          ) : (
            <ul className="notes">
              {data.map((n) => {
                const body = (
                  <>
                    <strong>{n.title}</strong>
                    {n.body && <div>{n.body}</div>}
                    <small>{ago(n.created_at)}</small>
                  </>
                );
                return (
                  <li key={n.id}>
                    {n.href ? (
                      <a
                        href={n.href}
                        className={n.read_at ? '' : 'is-new'}
                        onClick={(e) => {
                          e.preventDefault();
                          void close();
                          nav(n.href);
                        }}
                      >
                        {body}
                      </a>
                    ) : (
                      <div>{body}</div>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </Sheet>
      )}
    </>
  );
}
export function Shell({ children, tint }: { children?: ReactNode; tint?: string }) {
  const { session, signOut } = useSession(),
    [menu, setMenu] = useState(false),
    loc = useLocation(),
    nav = useNavigate(),
    u = session?.user;
  useEffect(() => setMenu(false), [loc.key]);
  // Nothing competes with finishing a list, or with someone else's celebration. Signed-in people on phones find this in the menu.
  const focus = /^\/create|^\/r\/|^\/receipt\//.test(loc.pathname);
  const create = (
    <Link className={btn('primary', u ? 'btn-s only-l' : 'btn-s')} to="/create">
      <Plus size={17} className="only-l" />
      Create a registry
    </Link>
  );
  return (
    <>
      <a className="skip" href="#main">
        Skip to content
      </a>
      <DemoBar />
      <header className="top" style={tint ? ({ '--top': tint } as CSSProperties) : undefined}>
        <div className="wrap">
          <Logo />
          <nav className="only-l" aria-label="Main">
            <NavLink to="/find">Find a registry</NavLink>
            <NavLink to="/gifts">Browse gifts</NavLink>
            <NavLink to="/help">How it works</NavLink>
            <NavLink to="/sell">For shops</NavLink>
          </nav>
          <span className="spacer only-s" />
          {u && <Notifications />}
          {u ? (
            <Link className={btn('quiet', 'btn-s only-l')} to={homeFor(u)}>
              {u.role === 'customer' ? 'My registries' : u.role === 'admin' ? 'Admin' : 'My shop'}
            </Link>
          ) : (
            session && (
              <Link className={btn('quiet', 'btn-s only-l')} to="/login">
                Sign in
              </Link>
            )
          )}
          {(!u || u.role === 'customer') && !focus && create}
          <button className="icon-btn only-s" aria-label="Menu" onClick={() => setMenu(true)}>
            <Menu size={23} />
          </button>
          {u && (
            <Button
              kind="quiet"
              className="btn-s only-l"
              onClick={() => {
                nav('/');
                void signOut();
              }}
            >
              Sign out
            </Button>
          )}
        </div>
      </header>
      {menu && (
        <Sheet title="Menu" onClose={() => setMenu(false)}>
          <nav className="menu">
            {u && <Link to={homeFor(u)}>{u.role === 'customer' ? 'My registries' : 'My dashboard'}</Link>}
            {u?.role === 'customer' && <Link to="/create">Create a registry</Link>}
            <Link to="/find">Find a registry</Link>
            <Link to="/gifts">Browse gifts</Link>
            <Link to="/given">Gifts you’ve given</Link>
            <Link to="/help">How it works</Link>
            <Link to="/sell">For shops</Link>
            {u ? (
              <button
                onClick={() => {
                  setMenu(false);
                  {
                    nav('/');
                    void signOut();
                  }
                }}
              >
                Sign out
              </button>
            ) : (
              <Link to="/login">Sign in</Link>
            )}
          </nav>
        </Sheet>
      )}
      <main id="main">
        <Suspense
          fallback={
            <div className="wrap page">
              <Skeleton n={3} kind="row" />
            </div>
          }
        >
          {children ?? <Outlet />}
        </Suspense>
      </main>
    </>
  );
}
export function Footer() {
  return (
    <footer className="foot">
      <div className="wrap">
        <div className="foot-main">
          <div className="stack">
            <Logo />
            <p style={{ maxWidth: '34ch' }}>
              {BRAND.meaning} Made in {BRAND.country}, for every celebration.
            </p>
          </div>
          <div>
            <h3>Celebrate</h3>
            <ul>
              {OCCASIONS.filter((o) =>
                ['wedding', 'birthday', 'baby', 'graduation', 'milestone'].includes(o.id),
              ).map((o) => (
                <li key={o.id}>
                  <Link to={`/create?for=${o.id}`}>{o.plural}</Link>
                </li>
              ))}
            </ul>
          </div>
          <div>
            <h3>Give</h3>
            <ul>
              <li>
                <Link to="/find">Find a registry</Link>
              </li>
              <li>
                <Link to="/gifts">Browse gifts</Link>
              </li>
              <li>
                <Link to="/given">Gifts you’ve given</Link>
              </li>
              <li>
                <Link to="/help#plans">If plans change</Link>
              </li>
              <li>
                <Link to="/help#refunds">Refunds</Link>
              </li>
            </ul>
          </div>
          <div>
            <h3>{BRAND.name}</h3>
            <ul>
              <li>
                <Link to="/help">How it works</Link>
              </li>
              <li>
                <Link to="/sell">Sell with us</Link>
              </li>
              <li>
                <Link to="/privacy">Privacy</Link>
              </li>
              <li>
                <Link to="/terms">Terms</Link>
              </li>
            </ul>
          </div>
        </div>
        <div className="foot-end">
          <span>
            © {new Date().getFullYear()} {BRAND.name}, Kigali
          </span>
          <span>Prices in Rwandan francs (RWF)</span>
        </div>
      </div>
    </footer>
  );
}
export function PublicLayout() {
  return (
    <Shell>
      <Outlet />
      <Footer />
    </Shell>
  );
}
