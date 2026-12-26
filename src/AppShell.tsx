import { Suspense, useEffect, useRef, useState } from 'react';
import { useAuth } from './auth/AuthProvider';
import { BottomNav } from './components/BottomNav';
import { LoginSheet, switchToNextLogin } from './components/LoginSwitcher';
import { ErrorBoundary } from './components/ErrorBoundary';
import { PageLayer } from './components/PageLayer';
import { UpdatePopup } from './components/UpdatePopup';
import { ConnectivityBanner } from './components/StatusBanners';
import { TopBar } from './components/TopBar';
import { SkeletonScreen } from './components/ui/Skeleton';
import { useLoginSlide } from './hooks/useLoginSlide';
import { useGoalCheers } from './hooks/useGoalCheers';
import { useGoogleReturn } from './hooks/useGoogleReturn';
import { useHashRoute } from './hooks/useHashRoute';
import { SCROLLER_ID, useKeyboardInset, useRubberBand, useScreenInPlace, useScrollMemory } from './hooks/useScrollShell';
import { Toast } from './components/Toast';
import { AddTransactionPage } from './pages/AddTransactionPage';
import { HomePage } from './pages/HomePage';
import type { PageProps } from './pages/pageProps';
import { EditTransactionPage, TransactionDetailPage } from './pages/TransactionDetailPage';
import { TransactionsPage } from './pages/TransactionsPage';
import { refreshFinance, startFinance, stopFinance, useFinance } from './store/financeStore';
import { showToast, useAppToast } from './store/toastStore';
import { ProfilePage } from './pages/ProfilePage';
import type { Route } from './types/routes';
import { routeDirection } from './utils/routeMotion';
import { openingRoute } from './utils/openingScreen';
import { savedSessionUser } from './lib/sessionFetch';
import { isTabRoot, routeToHash } from './utils/routes';
import { tabRoute } from './utils/navTabs';
import { lockTabOf } from './domain/lock';
import { AppLock, TabLock } from './components/LockScreen';
import { useNotifications } from './hooks/useNotifications';
import { rememberLogin, rememberPhoto, takeArrival } from './lib/logins';
import { loadLock, useLock } from './store/lockStore';
import { thumbnail } from './utils/thumbnail';
import { lazyPage } from './utils/lazyPage';
import { warmAnalytics } from './store/analyticsQueries';

/* Less-used screens load on first visit (smaller first download). The service worker caches every
   built file at install, so they still open offline. */
const AccountDetailPage = lazyPage(() => import('./pages/AccountDetailPage').then((m) => m.AccountDetailPage));
const CategoriesPage = lazyPage(() => import('./pages/CategoriesPage').then((m) => m.CategoriesPage));
const NotificationSettingsPage = lazyPage(() => import('./pages/NotificationSettingsPage').then((m) => m.NotificationSettingsPage));
const SecurityPage = lazyPage(() => import('./pages/SecurityPage').then((m) => m.SecurityPage));
const LoginPage = lazyPage(() => import('./pages/LoginPage').then((m) => m.LoginPage));
const FeedbackPage = lazyPage(() => import('./pages/FeedbackPage').then((m) => m.FeedbackPage));
const TransactionSettingsPage = lazyPage(() => import('./pages/TransactionSettingsPage').then((m) => m.TransactionSettingsPage));
const ResetPage = lazyPage(() => import('./pages/ResetPage').then((m) => m.ResetPage));
const DeleteAccountPage = lazyPage(() => import('./pages/DeleteAccountPage').then((m) => m.DeleteAccountPage));
const SyncPage = lazyPage(() => import('./pages/SyncPage').then((m) => m.SyncPage));
const ThemePage = lazyPage(() => import('./pages/ThemePage').then((m) => m.ThemePage));
const AccountsPage = lazyPage(() => import('./pages/AccountsPage').then((m) => m.AccountsPage));
const AddAccountPage = lazyPage(() => import('./pages/AddAccountPage').then((m) => m.AddAccountPage));
const NotificationsPage = lazyPage(() => import('./pages/NotificationsPage').then((m) => m.NotificationsPage));
const AddCardPage = lazyPage(() => import('./pages/AddCardPage').then((m) => m.AddCardPage));
const AnalyticsPage = lazyPage(() => import('./pages/AnalyticsPage').then((m) => m.AnalyticsPage));
const BudgetsPage = lazyPage(() => import('./pages/BudgetsPage').then((m) => m.BudgetsPage));
const CardDetailPage = lazyPage(() => import('./pages/CardDetailPage').then((m) => m.CardDetailPage));
const CardsPage = lazyPage(() => import('./pages/CardsPage').then((m) => m.CardsPage));
const GoalDetailPage = lazyPage(() => import('./pages/GoalDetailPage').then((m) => m.GoalDetailPage));
const GoalsPage = lazyPage(() => import('./pages/GoalsPage').then((m) => m.GoalsPage));
const RecurringPage = lazyPage(() => import('./pages/RecurringPage').then((m) => m.RecurringPage));
const ScheduleDetailPage = lazyPage(() => import('./pages/ScheduleDetailPage').then((m) => m.ScheduleDetailPage));
const ScheduleFormPage = lazyPage(() => import('./pages/ScheduleFormPage').then((m) => m.ScheduleFormPage));

/** Fetches the lazy screens once the app is idle, then the Analytics figures, so opening one never waits. */
function preloadScreens(fresh: boolean): void {
  void Promise.allSettled([AnalyticsPage, AccountsPage, AccountDetailPage, CardsPage, CardDetailPage, BudgetsPage, CategoriesPage, GoalsPage, GoalDetailPage, RecurringPage, ScheduleDetailPage, NotificationsPage, NotificationSettingsPage, SecurityPage, LoginPage, FeedbackPage, SyncPage, ThemePage, TransactionSettingsPage, ResetPage, DeleteAccountPage].map((page) => page.preload())).then(() => (fresh ? warmAnalytics() : undefined));
}

/** The code of the screen the app opens on is fetched at once, not when that screen is drawn. */
const FIRST: Partial<Record<Route['name'], { preload: () => Promise<unknown> }>> = { analytics: AnalyticsPage, accounts: AccountsPage, cards: CardsPage, budgets: BudgetsPage, goals: GoalsPage, recurring: RecurringPage };
void FIRST[openingRoute(savedSessionUser()?.id ?? null).name]?.preload().catch(() => undefined);

const TITLES: Record<Route['name'], string> = {
  home: 'Home',
  analytics: 'Reports',
  add: 'Add transaction',
  transactions: 'Transactions',
  profile: 'Profile',
  notifications: 'Notifications',
  sync: 'Sync',
  'notification-settings': 'Notification settings',
  theme: 'Custom theme',
  security: 'Security',
  login: 'Account',
  feedback: 'Feedback',
  'transaction-settings': 'Transactions',
  reset: 'Reset',
  'delete-account': 'Delete account',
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
    case 'sync':
      return <SyncPage {...pageProps} />;
    case 'notification-settings':
      return <NotificationSettingsPage {...pageProps} />;
    case 'theme':
      return <ThemePage {...pageProps} />;
    case 'security':
      return <SecurityPage {...pageProps} />;
    case 'login':
      return <LoginPage {...pageProps} />;
    case 'feedback':
      return <FeedbackPage {...pageProps} />;
    case 'transaction-settings':
      return <TransactionSettingsPage {...pageProps} />;
    case 'reset':
      return <ResetPage {...pageProps} />;
    case 'delete-account':
      return <DeleteAccountPage {...pageProps} />;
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
function useFinanceSession(userId: string | null, email: string, connected: boolean) {
  // The saved sign-in was renewed after a start without a connection: catch up now.
  const wasConnected = useRef(connected);
  useEffect(() => {
    if (connected && !wasConnected.current) void refreshFinance({ force: true });
    wasConnected.current = connected;
  }, [connected]);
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

/** An update restarts the app, so it is never offered in the middle of a form. */
const FORMS: ReadonlySet<Route['name']> = new Set(['add', 'transaction-edit', 'account-new', 'card-new', 'schedule-new', 'schedule-edit']);

/** Analytics keeps one page while its sections change (it slides them itself). */
const pageKey = (route: Route): string => (route.name === 'analytics' ? '#/analytics' : routeToHash(route));

/**
 * Signed-in app. The page scrolls inside `.app-scroll`; the document itself never scrolls, so a page
 * that is still loading (short) can't change the browser's toolbar or clamp the scroll, and the tab
 * bar, a sibling of the scroller, has nothing that could move it.
 */
export function AppShell() {
  const { user, connected } = useAuth();
  const { route, arrival, navigate, goBack, activeTab } = useHashRoute(user?.id ?? null);
  useFinanceSession(user?.id ?? null, user?.email ?? '', connected);
  useGoogleReturn(user);
  const profile = useFinance((s) => s.profile);
  const avatarUrl = useFinance((s) => s.avatarUrl);
  const { unread } = useNotifications();
  if (user) loadLock(user.id);
  const { lock, open } = useLock();
  const ready = useFinance((s) => s.status === 'ready');
  const waiting = useFinance((s) => s.status === 'idle' || s.status === 'loading');
  // The device copy shows first. Reports are fetched once the server has answered, not twice.
  const fresh = useFinance((s) => s.status === 'ready' && !s.fromCache);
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
  useScreenInPlace();
  useEffect(() => {
    document.title = `${TITLES[route.name]} · FinTrack`;
  }, [route]);
  useEffect(() => {
    const preload = () => preloadScreens(fresh);
    const idle = window.requestIdleCallback as typeof window.requestIdleCallback | undefined;
    const handle = idle ? idle(preload, { timeout: 2000 }) : window.setTimeout(preload, 600);
    return () => (idle ? window.cancelIdleCallback(handle) : window.clearTimeout(handle));
  }, [ready, fresh]);

  const tab = lockTabOf(route);
  const lockedTab = tab !== null && lock?.tabs.includes(tab) === true && !open.has(tab) ? tab : null;
  const appLocked = lock?.app === true && !open.has('app');
  useLoginSlide(!waiting || appLocked);
  useGoalCheers(appLocked || (lock?.tabs.includes('home') === true && !open.has('home')), (id) => navigate({ name: 'goal', id }));
  // Holding the Profile tab. With that tab locked, its PIN comes first, and leaving it forgets the wish.
  const profileLocked = lock?.tabs.includes('profile') === true && !open.has('profile');
  const [switching, setSwitching] = useState(false);
  useEffect(() => {
    if (profileLocked && tab !== 'profile') setSwitching(false);
  }, [route]);
  // After a switch: whose login this is, once its PIN is in.
  useEffect(() => {
    const login = appLocked || !user ? null : takeArrival(user.id);
    if (login) showToast(login.name || login.email, 'info', undefined, login);
  }, [appLocked, user]);
  // The name shown when switching logins.
  const [userId, email, fullName] = [user?.id, user?.email, profile?.fullName];
  useEffect(() => {
    if (userId && email) rememberLogin({ id: userId, email, name: fullName ?? '' });
  }, [userId, email, fullName]);
  // And its picture, for when another login is in use.
  const photoUrl = useFinance((s) => s.avatarUrl);
  const hasPhoto = profile ? profile.avatarPath !== null : undefined;
  useEffect(() => {
    if (!userId || profile?.id !== userId) return undefined;
    if (hasPhoto === false) rememberPhoto(userId, null);
    if (!hasPhoto || !photoUrl) return undefined;
    let current = true;
    void thumbnail(photoUrl).then((photo) => current && photo && rememberPhoto(userId, photo));
    return () => {
      current = false;
    };
  }, [userId, profile?.id, hasPhoto, photoUrl]);

  const showTopBar = isTabRoot(route);
  return (
    <>
      <div className="app-scroll" id={SCROLLER_ID} ref={scrollerRef}>
        <ConnectivityBanner onReview={() => navigate({ name: 'sync' })} />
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
          <PageLayer key={shownKey} page={shownKey} under={false} still={arrival === 'restore'} direction={direction}>
            <ErrorBoundary resetKey={shownKey}>
              <Suspense fallback={<SkeletonScreen variant="list" label="Loading…" />}>
                {lockedTab ? <TabLock tab={lockedTab} title={TITLES[lockedTab]} /> : <PageFor route={route} pageProps={{ navigate, goBack }} />}
              </Suspense>
            </ErrorBoundary>
          </PageLayer>
        </main>
      </div>
      <BottomNav page={shownKey} activeTab={activeTab} onSelect={(tab) => navigate(tabRoute(tab))}
        onHoldProfile={() => {
          if (profileLocked) navigate(tabRoute('profile'));
          setSwitching(true);
        }}
        onDoubleTapProfile={() => user !== null && !profileLocked && switchToNextLogin(user.id)}
      />
      <LoginSheet isOpen={switching && !profileLocked && !appLocked} onClose={() => setSwitching(false)} />
      <Toast toast={toast} />
      <UpdatePopup busy={appLocked || FORMS.has(route.name)} />
      <AppLock />
    </>
  );
}
