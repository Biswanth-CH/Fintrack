import type { Route } from '../types/routes';
import { DEFAULT_ANALYTICS_VIEW, isTabRoot } from './routes';

/** Bottom navigation, left to right. Add is the centre tab. */
export const NAV_TABS = ['home', 'analytics', 'add', 'transactions', 'profile'] as const;
export type NavTabId = (typeof NAV_TABS)[number];

export function tabRoute(tab: NavTabId): Route {
  return tab === 'analytics' ? { name: 'analytics', view: DEFAULT_ANALYTICS_VIEW } : { name: tab };
}

/** Which tab is lit for a route (stacked pages keep the tab they were opened from). */
export function activeNavTab(route: Route, previousTab: NavTabId = 'home'): NavTabId {
  if (isTabRoot(route)) return route.name;
  // Settings pages only ever open from Profile, also from a link or after a reload.
  return route.name === 'sync' || route.name === 'theme' || route.name === 'security' || route.name === 'login' || route.name === 'feedback' || route.name === 'notification-settings' ? 'profile' : previousTab;
}

/* Reused verbatim from GymTrack's navTabs.ts (pill dragging maths). */

/** Finger-following pill: left edge (px from the track start) so its centre is under the finger. */
export function pillOffsetAt(fingerX: number, trackLeft: number, trackWidth: number, count: number = NAV_TABS.length): number {
  if (trackWidth <= 0) return 0;
  const slot = trackWidth / count;
  const offset = fingerX - trackLeft - slot / 2;
  return Math.max(0, Math.min(trackWidth - slot, offset));
}

/** The tab the pill settles on when the finger lifts: the one it covers most. */
export function nearestTabForOffset(offset: number, trackWidth: number, count: number = NAV_TABS.length): number {
  if (trackWidth <= 0) return 0;
  const slot = trackWidth / count;
  return Math.max(0, Math.min(count - 1, Math.round(offset / slot)));
}
