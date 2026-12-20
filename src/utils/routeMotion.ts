import type { Route } from '../types/routes';

/**
 * Which way a page change moves (GymTrack's model): `forward` slides in from the right,
 * `back` from the left, `tab` cross-fades with a slight zoom (no sideways travel).
 */
export type RouteDirection = 'forward' | 'back' | 'tab';

export function routeDepth(route: Route): number {
  switch (route.name) {
    case 'notifications':
    case 'accounts':
    case 'transaction':
    case 'budgets':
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
  return 'tab';
}
