import type { Route } from '../types/routes';
import { NAV_TABS } from './navTabs';
import { ANALYTICS_VIEWS, isTabRoot } from './routes';

/**
 * Which way a page change moves (GymTrack's model): `forward` slides in from the right,
 * `back` from the left. Between tabs the page slides the way the tab lies: `tab-next` from the right,
 * `tab-prev` from the left. `tab` (first paint, same-level pages) only fades.
 */
export type RouteDirection = 'forward' | 'back' | 'tab' | 'tab-next' | 'tab-prev';

export function routeDepth(route: Route): number {
  switch (route.name) {
    case 'notifications':
    case 'sync':
    case 'notification-settings':
    case 'theme':
    case 'security':
    case 'login':
    case 'feedback':
    case 'transaction-settings':
    case 'reset':
    case 'delete-account':
    case 'accounts':
    case 'transaction':
    case 'budgets':
    case 'categories':
    case 'goals':
    case 'cards':
    case 'recurring':
      return 1;
    case 'account-new':
    case 'account':
    case 'transaction-edit':
    case 'goal':
    case 'card':
    case 'card-new':
    case 'schedule':
    case 'schedule-new':
      return 2;
    case 'schedule-edit':
      return 3;
    default:
      return 0;
  }
}

export function routeDirection(previous: Route | null, next: Route): RouteDirection {
  if (!previous) return 'tab';
  const from = routeDepth(previous);
  const to = routeDepth(next);
  if (to > from) return 'forward';
  if (to < from) return 'back';
  if (isTabRoot(previous) && isTabRoot(next)) {
    const step =
      previous.name === 'analytics' && next.name === 'analytics'
        ? ANALYTICS_VIEWS.indexOf(next.view) - ANALYTICS_VIEWS.indexOf(previous.view)
        : NAV_TABS.indexOf(next.name) - NAV_TABS.indexOf(previous.name);
    if (step !== 0) return step > 0 ? 'tab-next' : 'tab-prev';
  }
  return 'tab';
}
