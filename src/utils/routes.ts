import type { AnalyticsView, Route, TabRoute } from '../types/routes';

/**
 * Hash routes (no server rewrites needed; auth codes use `?code=` so they never collide):
 *   #/                         Home
 *   #/analytics[/<view>]       Analytics (expense | overview | income | budgets | savings)
 *   #/add                      Add transaction
 *   #/transactions             Transactions
 *   #/transactions/<id>        Transaction detail          (stacked)
 *   #/transactions/<id>/edit   Edit transaction            (stacked)
 *   #/profile                  Profile settings (bottom tab AND the top-right avatar)
 *   #/profile/<page>           sync | notifications | theme | security | login | feedback | transactions | reset | delete-account (stacked)
 *   #/accounts                 Manage accounts             (stacked)
 *   #/accounts/new             Add account                 (stacked)
 *   #/accounts/<id>            Account detail              (stacked)
 *   #/notifications            Notifications               (stacked)
 *   #/budgets                  Budgets                     (stacked)
 *   #/categories               Edit categories             (stacked)
 *   #/goals[/<id>]             Savings goals / one goal    (stacked)
 *   #/cards[/new|/<id>]        Credit cards / add / one    (stacked)
 *   #/recurring                Recurring income + autopay  (stacked)
 *   #/recurring/new/<kind>     New schedule (income|expense)
 *   #/recurring/<id>[/edit]    Schedule / edit schedule
 */

export const ANALYTICS_VIEWS: readonly AnalyticsView[] = ['expense', 'income', 'overview', 'budgets', 'savings'];
export const DEFAULT_ANALYTICS_VIEW: AnalyticsView = 'expense';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function parseHash(hash: string): Route {
  const segments = hash.replace(/^#\/?/, '').split(/[/?]/).filter(Boolean);
  const [first, second, third] = segments;
  switch (first) {
    case 'analytics': {
      const view = second as AnalyticsView | undefined;
      return { name: 'analytics', view: view && ANALYTICS_VIEWS.includes(view) ? view : DEFAULT_ANALYTICS_VIEW };
    }
    case 'add':
      return { name: 'add' };
    case 'transactions':
      if (second && UUID.test(second)) return third === 'edit' ? { name: 'transaction-edit', id: second.toLowerCase() } : { name: 'transaction', id: second.toLowerCase() };
      return { name: 'transactions' };
    case 'profile':
      if (second === 'notifications') return { name: 'notification-settings' };
      if (second === 'transactions') return { name: 'transaction-settings' };
      return second === 'sync' || second === 'theme' || second === 'security' || second === 'login' || second === 'feedback' || second === 'reset' || second === 'delete-account' ? { name: second } : { name: 'profile' };
    case 'accounts':
      if (second === 'new') return { name: 'account-new' };
      if (second && UUID.test(second)) return { name: 'account', id: second.toLowerCase() };
      return { name: 'accounts' };
    case 'notifications':
      return { name: 'notifications' };
    case 'budgets':
      return { name: 'budgets' };
    case 'categories':
      return { name: 'categories' };
    case 'goals':
      return second && UUID.test(second) ? { name: 'goal', id: second.toLowerCase() } : { name: 'goals' };
    case 'cards':
      if (second === 'new') return { name: 'card-new' };
      return second && UUID.test(second) ? { name: 'card', id: second.toLowerCase() } : { name: 'cards' };
    case 'recurring':
      if (second === 'new') return { name: 'schedule-new', kind: third === 'income' ? 'income' : 'expense' };
      if (second && UUID.test(second)) return third === 'edit' ? { name: 'schedule-edit', id: second.toLowerCase() } : { name: 'schedule', id: second.toLowerCase() };
      return { name: 'recurring' };
    default:
      return { name: 'home' };
  }
}

export function routeToHash(route: Route): string {
  switch (route.name) {
    case 'home':
      return '#/';
    case 'analytics':
      return route.view === DEFAULT_ANALYTICS_VIEW ? '#/analytics' : `#/analytics/${route.view}`;
    case 'sync':
    case 'theme':
    case 'security':
    case 'login':
    case 'feedback':
    case 'reset':
    case 'delete-account':
      return `#/profile/${route.name}`;
    case 'transaction-settings':
      return '#/profile/transactions';
    case 'notification-settings':
      return '#/profile/notifications';
    case 'account-new':
      return '#/accounts/new';
    case 'account':
      return `#/accounts/${route.id}`;
    case 'transaction':
      return `#/transactions/${route.id}`;
    case 'transaction-edit':
      return `#/transactions/${route.id}/edit`;
    case 'goal':
      return `#/goals/${route.id}`;
    case 'card-new':
      return '#/cards/new';
    case 'card':
      return `#/cards/${route.id}`;
    case 'schedule-new':
      return `#/recurring/new/${route.kind}`;
    case 'schedule':
      return `#/recurring/${route.id}`;
    case 'schedule-edit':
      return `#/recurring/${route.id}/edit`;
    default:
      return `#/${route.name}`;
  }
}

export function isTabRoot(route: Route): route is TabRoute {
  return ['home', 'analytics', 'add', 'transactions', 'profile'].includes(route.name);
}

/** Natural parents, used when a stacked page is opened by a deep link (nothing beneath it yet). */
function defaultChain(route: Route): string[] {
  switch (route.name) {
    case 'accounts':
    case 'sync':
    case 'theme':
    case 'security':
    case 'login':
    case 'feedback':
    case 'transaction-settings':
    case 'reset':
    case 'delete-account':
    case 'notification-settings':
      return ['#/', '#/profile', routeToHash(route)];
    case 'account-new':
    case 'account':
      return ['#/', '#/profile', '#/accounts', routeToHash(route)];
    case 'transaction':
      return ['#/', '#/transactions', routeToHash(route)];
    case 'transaction-edit':
      return ['#/', '#/transactions', `#/transactions/${route.id}`, routeToHash(route)];
    case 'goal':
      return ['#/', '#/goals', routeToHash(route)];
    case 'card':
    case 'card-new':
      return ['#/', '#/cards', routeToHash(route)];
    case 'schedule':
    case 'schedule-new':
      return ['#/', '#/recurring', routeToHash(route)];
    case 'schedule-edit':
      return ['#/', '#/recurring', `#/recurring/${route.id}`, routeToHash(route)];
    default:
      return ['#/', routeToHash(route)];
  }
}

/**
 * The history chain of a page: the hashes beneath it, ending with the page itself.
 * Home is the root of every chain, so Back from any tab returns Home and Back on Home leaves
 * the app. Stacked pages sit on top of whatever page opened them; opening a page that is
 * already in the chain returns to it instead of stacking a duplicate.
 */
export function chainFor(route: Route, currentChain?: readonly string[]): string[] {
  const hash = routeToHash(route);
  if (route.name === 'home') return ['#/'];
  if (isTabRoot(route)) return ['#/', hash];
  if (!currentChain || currentChain.length === 0) return defaultChain(route);
  const existing = currentChain.indexOf(hash);
  if (existing >= 0) return currentChain.slice(0, existing + 1);
  return [...currentChain, hash];
}

/** Chain for a page opened by a deep link or reload. */
export function initialChain(route: Route): string[] {
  return route.name === 'home' ? ['#/'] : defaultChain(route);
}

export interface NavigationPlan {
  /** History entries to step back (history.go(-back)). */
  back: number;
  /** Hashes to push afterwards, in order. */
  push: string[];
}

/**
 * How to move from one chain to another without leaving stale entries in browser history:
 * step back to the deepest page both chains share, then push the rest of the target chain.
 * (Same idea as GymTrack's hierarchical history; pure so it is unit-tested.)
 */
export function planNavigation(current: readonly string[], target: readonly string[]): NavigationPlan {
  let shared = 0;
  while (shared < current.length && shared < target.length && current[shared] === target[shared]) shared += 1;
  if (shared === current.length && shared === target.length) return { back: 0, push: [] };
  if (shared === 0) return { back: 0, push: [...target] };
  return { back: current.length - shared, push: target.slice(shared) };
}
