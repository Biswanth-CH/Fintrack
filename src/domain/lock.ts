import type { Route } from '../types/routes';

/** What a PIN can cover: the whole app, or some tabs. Add only writes, so it is not one of them. */
export const LOCK_TABS = ['home', 'analytics', 'transactions', 'profile'] as const;
export type LockTab = (typeof LOCK_TABS)[number];

export const PIN_LENGTH = 4;
/** Wrong tries before a pause, and how long the pause is. */
export const PIN_TRIES = 5;
export const PIN_PAUSE_MS = 30_000;
/** Away from the app this long, it locks again. */
export const RELOCK_AFTER_MS = 60_000;

/** The tab a page belongs to, so a locked tab can't be read through one of its own pages. */
export function lockTabOf(route: Route): LockTab | null {
  switch (route.name) {
    case 'add':
      return null;
    case 'analytics':
      return 'analytics';
    case 'transactions':
    case 'transaction':
    case 'transaction-edit':
    case 'transaction-settings':
      return 'transactions';
    case 'profile':
    case 'sync':
    case 'theme':
    case 'security':
    case 'login':
    case 'feedback':
    case 'reset':
    case 'delete-account':
    case 'notification-settings':
    case 'categories':
    case 'accounts':
    case 'account':
    case 'account-new':
      return 'profile';
    default:
      return 'home';
  }
}

/** The wait after a wrong PIN: none for the first tries, then a pause after every try. */
export function pauseAfter(wrongTries: number): number {
  return wrongTries >= PIN_TRIES ? PIN_PAUSE_MS : 0;
}
