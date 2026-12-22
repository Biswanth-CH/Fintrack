import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { AuthProvider, useAuth } from './auth/AuthProvider';
import { BottomNav, BottomNavPlaceholder } from './components/BottomNav';
import { ErrorBoundary } from './components/ErrorBoundary';
import { PageLayer } from './components/PageLayer';
import { ConnectivityBanner, UpdateBanner } from './components/StatusBanners';
import { TopBar } from './components/TopBar';
import { SkeletonScreen } from './components/ui/Skeleton';
import { useGoogleReturn } from './hooks/useGoogleReturn';
import { useHashRoute } from './hooks/useHashRoute';
import { SCROLLER_ID, useKeyboardInset, useRubberBand, useScrollMemory } from './hooks/useScrollShell';
import { SUPABASE_CONFIG } from './lib/supabaseConfig';
import { AuthPage, ResetPasswordPage } from './pages/AuthPage';
import { Toast } from './components/Toast';
import { AddTransactionPage } from './pages/AddTransactionPage';
import { HomePage } from './pages/HomePage';
import type { PageProps } from './pages/pageProps';
import { EditTransactionPage, TransactionDetailPage } from './pages/TransactionDetailPage';
import { TransactionsPage } from './pages/TransactionsPage';
import { refreshFinance, startFinance, stopFinance, unreadCount, useFinance } from './store/financeStore';
import { useAppToast } from './store/toastStore';
import { ProfilePage } from './pages/ProfilePage';
import { SetupRequiredPage } from './pages/SetupRequiredPage';
import type { Route } from './types/routes';
import { routeDirection } from './utils/routeMotion';
import { isTabRoot, routeToHash } from './utils/routes';
import { tabRoute } from './utils/navTabs';

/* Less-used screens load on first visit (smaller first download). The service worker caches every
   built file at install, so they still open offline. */
const AccountDetailPage = lazy(() => import('./pages/AccountDetailPage').then((m) => ({ default: m.AccountDetailPage })));
const CategoriesPage = lazy(() => import('./pages/CategoriesPage').then((m) => ({ default: m.CategoriesPage })));
const AccountsPage = lazy(() => import('./pages/AccountsPage').then((m) => ({ default: m.AccountsPage })));
const AddAccountPage = lazy(() => import('./pages/AddAccountPage').then((m) => ({ default: m.AddAccountPage })));
const NotificationsPage = lazy(() => import('./pages/NotificationsPage').then((m) => ({ default: m.NotificationsPage })));
const AddCardPage = lazy(() => import('./pages/AddCardPage').then((m) => ({ default: m.AddCardPage })));
const AnalyticsPage = lazy(() => import('./pages/AnalyticsPage').then((m) => ({ default: m.AnalyticsPage })));
const BudgetsPage = lazy(() => import('./pages/BudgetsPage').then((m) => ({ default: m.BudgetsPage })));
const CardDetailPage = lazy(() => import('./pages/CardDetailPage').then((m) => ({ default: m.CardDetailPage })));
const CardsPage = lazy(() => import('./pages/CardsPage').then((m) => ({ default: m.CardsPage })));
const GoalDetailPage = lazy(() => import('./pages/GoalDetailPage').then((m) => ({ default: m.GoalDetailPage })));
const GoalsPage = lazy(() => import('./pages/GoalsPage').then((m) => ({ default: m.GoalsPage })));
const RecurringPage = lazy(() => import('./pages/RecurringPage').then((m) => ({ default: m.RecurringPage })));
const ScheduleDetailPage = lazy(() => import('./pages/ScheduleDetailPage').then((m) => ({ default: m.ScheduleDetailPage })));
const ScheduleFormPage = lazy(() => import('./pages/ScheduleFormPage').then((m) => ({ default: m.ScheduleFormPage })));

/** Fetches the lazy screens once the app is idle, so opening one never waits (or flashes a skeleton). */
function preloadScreens(): void {
  void Promise.allSettled([
    import('./pages/AccountsPage'),
    import('./pages/AccountDetailPage'),
    import('./pages/AnalyticsPage'),
    import('./pages/CardsPage'),
    import('./pages/CardDetailPage'),
    import('./pages/GoalsPage'),
    import('./pages/GoalDetailPage'),
    import('./pages/RecurringPage'),
    import('./pages/ScheduleDetailPage'),
    import('./pages/BudgetsPage'),
    import('./pages/CategoriesPage'),
  ]);
}

const TITLES: Record<Route['name'], string> = {
  home: 'Home',
  analytics: 'Analytics',
  add: 'Add transaction',
  transactions: 'Transactions',
  profile: 'Profile',
  notifications: 'Notifications',
  accounts: 'Accounts',
  'account-new': 'Add account',
  account: 'Account',
  transaction: 'Transaction',
  'transaction-edit': 'Edit transaction',
  budgets: 'Budgets',
  categories: 'Categories',
  goals: 'Savings goals',
  goal: 'Goal',
  cards: 'Credit cards',
  'card-new': 'Add credit card',
  card: 'Credit card',
  recurring: 'Recurring',
  'schedule-new': 'New schedule',
  schedule: 'Schedule',
  'schedule-edit': 'Edit schedule',
};

function PageFor({ route, pageProps }: { route: Route; pageProps: PageProps }) {
  switch (route.name) {
    case 'home':
      return <HomePage {...pageProps} />;
    case 'analytics':
      return <AnalyticsPage view={route.view} {...pageProps} />;
    case 'add':
      return <AddTransactionPage {...pageProps} />;
    case 'transactions':
      return <TransactionsPage {...pageProps} />;
    case 'profile':
      return <ProfilePage {...pageProps} />;
    case 'notifications':
      return <NotificationsPage {...pageProps} />;
    case 'accounts':
      return <AccountsPage {...pageProps} />;
    case 'account-new':
      return <AddAccountPage {...pageProps} />;
    case 'account':
      return <AccountDetailPage key={route.id} id={route.id} {...pageProps} />;
    case 'transaction':
      return <TransactionDetailPage key={route.id} id={route.id} {...pageProps} />;
    case 'transaction-edit':
      return <EditTransactionPage key={route.id} id={route.id} {...pageProps} />;
    case 'budgets':
      return <BudgetsPage {...pageProps} />;
    case 'categories':
      return <CategoriesPage {...pageProps} />;
    case 'goals':
      return <GoalsPage {...pageProps} />;
    case 'goal':
      return <GoalDetailPage key={route.id} id={route.id} {...pageProps} />;
    case 'cards':
      return <CardsPage {...pageProps} />;
    case 'card-new':
      return <AddCardPage {...pageProps} />;
    case 'card':
      return <CardDetailPage key={route.id} id={route.id} {...pageProps} />;
    case 'recurring':
      return <RecurringPage {...pageProps} />;
    case 'schedule-new':
      return <ScheduleFormPage key={route.kind} kind={route.kind} {...pageProps} />;
    case 'schedule':
      return <ScheduleDetailPage key={route.id} id={route.id} {...pageProps} />;
    case 'schedule-edit':
      return <ScheduleFormPage key={route.id} id={route.id} {...pageProps} />;
  }
}

/** Loads the person's data on sign-in and refreshes it when the app regains focus or the network. */
function useFinanceSession(userId: string | null, email: string) {
  useEffect(() => {
    if (!userId) return undefined;
    void startFinance(userId, email);
    const refresh = () => {
      if (document.visibilityState === 'visible') void refreshFinance();
    };
    const online = () => void refreshFinance({ force: true });
    document.addEventListener('visibilitychange', refresh);
    window.addEventListener('focus', refresh);
    window.addEventListener('online', online);
    return () => {
      document.removeEventListener('visibilitychange', refresh);
      window.removeEventListener('focus', refresh);
      window.removeEventListener('online', online);
      stopFinance();
    };
  }, [userId, email]);
}

/** Analytics keeps one page while its sections change (it slides them itself). */
const pageKey = (route: Route): string => (route.name === 'analytics' ? '#/analytics' : routeToHash(route));

/**
 * Signed-in app. The page scrolls inside `.app-scroll`; the document itself never scrolls, so a page
 * that is still loading (short) can't change the browser's toolbar or clamp the scroll, and the tab
 * bar, a sibling of the scroller, has nothing that could move it.
 */
function AppShell() {
  const { user } = useAuth();
  const { route, navigate, goBack, activeTab } = useHashRoute();
  useFinanceSession(user?.id ?? null, user?.email ?? '');
  useGoogleReturn(user);
  const profile = useFinance((s) => s.profile);
  const avatarUrl = useFinance((s) => s.avatarUrl);
  const unread = useFinance(unreadCount);
  const toast = useAppToast();
  // Derived while rendering, so a new page mounts once, already knowing which way it moves.
  const [shown, setShown] = useState(() => ({ route, direction: routeDirection(null, route) }));
  if (shown.route !== route) setShown({ route, direction: routeDirection(shown.route, route) });
  const { direction } = shown;
  const shownKey = pageKey(route);
  const scrollerRef = useRef<HTMLDivElement>(null);
  const contentRef = useRef<HTMLElement>(null);
  useScrollMemory(scrollerRef, shownKey, direction === 'back');
  useRubberBand(scrollerRef, contentRef);
  useKeyboardInset();
  useEffect(() => {
    document.title = `${TITLES[route.name]} · FinTrack`;
  }, [route]);
  useEffect(() => {
    const idle = window.requestIdleCallback as typeof window.requestIdleCallback | undefined;
    const handle = idle ? idle(preloadScreens, { timeout: 4000 }) : window.setTimeout(preloadScreens, 2000);
    return () => (idle ? window.cancelIdleCallback(handle) : window.clearTimeout(handle));
  }, []);

  const showTopBar = isTabRoot(route);
  return (
    <>
      <div className="app-scroll" id={SCROLLER_ID} ref={scrollerRef}>
        <UpdateBanner />
        <ConnectivityBanner onReview={() => navigate({ name: 'profile' })} />
        <main id="main-content" tabIndex={-1} className="app app--with-nav" ref={contentRef}>
          {showTopBar && (
            <TopBar
              title={TITLES[route.name]}
              userName={profile?.fullName || user?.email || ''}
              photoUrl={avatarUrl}
              unreadCount={unread}
              onOpenNotifications={() => navigate({ name: 'notifications' })}
              onOpenProfile={() => navigate({ name: 'profile' })}
            />
          )}
          <PageLayer key={shownKey} under={false} still={false} direction={direction}>
            <ErrorBoundary resetKey={shownKey}>
              <Suspense fallback={<SkeletonScreen variant="list" label="Loading…" />}>
                <PageFor route={route} pageProps={{ navigate, goBack }} />
              </Suspense>
            </ErrorBoundary>
          </PageLayer>
        </main>
      </div>
      <BottomNav activeTab={activeTab} onSelect={(tab) => navigate(tabRoute(tab))} />
      <Toast toast={toast} />
    </>
  );
}

/** A saved session means the app (with its tab bar) is about to appear, not the sign-in page. */
function hasSavedSession(): boolean {
  try {
    return window.localStorage.getItem('fintrack-auth') !== null;
  } catch {
    return false;
  }
}

function Gate() {
  const { status } = useAuth();
  useEffect(() => {
    if (status !== 'signed-in') document.title = 'FinTrack';
    // Every new sign-in starts on Home (a reload of a signed-in session keeps its page).
    if (status === 'signed-out' && window.location.hash !== '' && window.location.hash !== '#/') {
      window.history.replaceState(null, '', `${window.location.pathname}${window.location.search}#/`);
    }
  }, [status]);

  if (status === 'loading') {
    return (
      <>
        <div className="app-scroll">
          <main className="app app--with-nav">
            <SkeletonScreen variant="dashboard" label="Restoring your session…" />
          </main>
        </div>
        {hasSavedSession() && <BottomNavPlaceholder />}
      </>
    );
  }
  if (status === 'recovery') {
    return (
      <main className="app">
        <ResetPasswordPage />
      </main>
    );
  }
  if (status === 'signed-out') {
    return (
      <main className="app">
        <AuthPage />
      </main>
    );
  }
  return <AppShell />;
}

export default function App() {
  if (!SUPABASE_CONFIG.ok) {
    return (
      <main className="app">
        <SetupRequiredPage problems={SUPABASE_CONFIG.problems} />
      </main>
    );
  }
  return (
    <ErrorBoundary fullPage>
      <AuthProvider>
        <Gate />
      </AuthProvider>
    </ErrorBoundary>
  );
}
