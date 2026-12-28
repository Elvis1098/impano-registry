import { type ReactNode, Suspense, lazy, useEffect } from 'react';
import { Navigate, Outlet, Route, Routes, useLocation, useNavigationType } from 'react-router';
import { BRAND } from '../shared/brand';
import { type SessionUser, homeFor, useSession } from './lib/session';
import { PublicLayout, Shell } from './ui/Layout';
import { Skeleton } from './ui/index';
import { Find, GiftPage, Gifts } from './pages/Browse';
import Give, { GivenPage, Receipt, Reserved, Sandbox } from './pages/Give';
import GoalPage from './pages/Goal';
import Home from './pages/Home';
import RegistryPage from './pages/Registry';
// Guests on phones download what they need to give, and nothing else until they go looking for it.
const part = <M extends Record<string, any>, K extends keyof M & string>(load: () => Promise<M>, name: K) =>
  lazy(async () => ({ default: (await load())[name] as React.ComponentType<any> }));
const owner = () => import('./pages/Owner'),
  shop = () => import('./pages/shop/Shop'),
  admin = () => import('./pages/admin/Admin');
const auth = () => import('./pages/Auth'),
  info = () => import('./pages/Info'),
  Create = lazy(() => import('./pages/Create'));
const AuthPage = part(auth, 'AuthPage'),
  Recover = part(auth, 'Recover'),
  Reset = part(auth, 'Reset'),
  Help = part(info, 'Help'),
  Legal = part(info, 'Legal'),
  NotFound = part(info, 'NotFound'),
  Sell = part(info, 'Sell');
const MyRegistries = part(owner, 'MyRegistries'),
  ManageRegistry = part(owner, 'ManageRegistry');
const ShopLayout = part(shop, 'ShopLayout'),
  ShopToday = part(shop, 'ShopToday'),
  ShopOrders = part(shop, 'ShopOrders'),
  ShopProducts = part(shop, 'ShopProducts'),
  ShopSales = part(shop, 'ShopSales');
const AdminLayout = part(admin, 'AdminLayout'),
  AdminOverview = part(admin, 'AdminOverview'),
  AdminList = part(admin, 'AdminList'),
  AdminShops = part(admin, 'AdminShops'),
  AdminCommission = part(admin, 'AdminCommission');
/** The server enforces access; this only decides which screen to show. */
function Only({ role, children }: { role: SessionUser['role']; children?: ReactNode }) {
  const { session } = useSession(),
    loc = useLocation();
  if (!session)
    return (
      <div className="wrap page">
        <Skeleton n={3} kind="row" />
      </div>
    );
  if (!session.user)
    return <Navigate to={`/login?next=${encodeURIComponent(loc.pathname + loc.search)}`} replace />;
  return session.user.role === role ? (
    <Suspense
      fallback={
        <div className="wrap page">
          <Skeleton n={3} kind="row" />
        </div>
      }
    >
      {children ?? <Outlet />}
    </Suspense>
  ) : (
    <Navigate to={homeFor(session.user)} replace />
  );
}
const TITLES: [RegExp, string][] = [
  [/^\/find/, 'Find a registry'],
  [/^\/gifts/, 'Browse gifts'],
  [/^\/help/, 'How it works'],
  [/^\/sell/, 'Sell with us'],
  [/^\/create/, 'Create a registry'],
  [/^\/login/, 'Sign in'],
  [/^\/recover/, 'Can’t sign in?'],
  [/^\/reset/, 'Choose a new password'],
  [/^\/reserved/, 'A gift you’re getting'],
  [/^\/me/, 'My registries'],
  [/^\/retailer/, 'My shop'],
  [/^\/admin/, 'Administration'],
  [/^\/receipt/, 'Your gift'],
  [/^\/given/, 'Gifts you’ve given'],
  [/^\/sandbox/, 'Test payment'],
  [/^\/privacy/, 'Privacy'],
  [/^\/terms/, 'Terms'],
];
function PageEffects() {
  const { pathname, hash } = useLocation(),
    kind = useNavigationType();
  useEffect(() => {
    const t = TITLES.find(([r]) => r.test(pathname));
    if (!pathname.startsWith('/r/'))
      document.title = t ? `${t[1]} | ${BRAND.name}` : `${BRAND.name}: gift registries for every occasion`;
  }, [pathname]);
  // Opening a gift on a registry keeps the guest's place in the list.
  const spot = pathname.replace(/^(\/r\/[^/]+)\/g\/.*/, '$1');
  useEffect(() => {
    if (kind !== 'POP' && !hash) window.scrollTo(0, 0);
  }, [spot]); // eslint-disable-line
  return null;
}
export default function App() {
  return (
    <>
      <PageEffects />
      <Routes>
        <Route index element={<Home />} />
        <Route element={<PublicLayout />}>
          <Route path="find" element={<Find />} />
          <Route path="gifts" element={<Gifts />} />
          <Route path="gifts/:id" element={<GiftPage />} />
          <Route path="help" element={<Help />} />
          <Route path="sell" element={<Sell />} />
          <Route path="privacy" element={<Legal doc="privacy" />} />
          <Route path="terms" element={<Legal doc="terms" />} />
          <Route path="r/:slug" element={<RegistryPage />} />
          <Route path="r/:slug/g/:gift" element={<RegistryPage />} />
          <Route path="r/:slug/goal/:goal" element={<GoalPage />} />
          <Route path="given" element={<GivenPage />} />
          <Route path="receipt/:token" element={<Receipt />} />
          <Route path="reserved/:token" element={<Reserved />} />
          <Route path="me" element={<Only role="customer" />}>
            <Route index element={<MyRegistries />} />
            <Route path="r/:id" element={<ManageRegistry />} />
          </Route>
          <Route path="*" element={<NotFound />} />
        </Route>
        <Route element={<Shell />}>
          <Route path="r/:slug/give/:gift" element={<Give />} />
          <Route path="create" element={<Create />} />
          <Route path="login" element={<AuthPage mode="login" />} />
          <Route path="signup" element={<AuthPage mode="signup" />} />
          <Route path="recover" element={<Recover />} />
          <Route path="reset/:token" element={<Reset />} />
        </Route>
        <Route path="sandbox/:ref" element={<Sandbox />} />
        <Route
          path="retailer"
          element={
            <Only role="retailer">
              <ShopLayout />
            </Only>
          }
        >
          <Route index element={<ShopToday />} />
          <Route path="orders" element={<ShopOrders />} />
          <Route path="products" element={<ShopProducts />} />
          <Route path="sales" element={<ShopSales />} />
        </Route>
        <Route
          path="admin"
          element={
            <Only role="admin">
              <AdminLayout />
            </Only>
          }
        >
          <Route index element={<AdminOverview />} />
          {[
            'orders',
            'goals',
            'requests',
            'goal-payments',
            'moves',
            'messages',
            'payments',
            'refunds',
            'disputes',
            'registries',
            'products',
            'users',
            'recoveries',
            'activity',
          ].map((v) => (
            <Route key={v} path={v} element={<AdminList key={v} view={v} />} />
          ))}
          <Route path="retailers" element={<AdminShops />} />
          <Route path="commissions" element={<AdminCommission />} />
        </Route>
      </Routes>
    </>
  );
}
