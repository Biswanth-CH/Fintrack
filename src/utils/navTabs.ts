import type { Route } from '../types/routes';
import { DEFAULT_ANALYTICS_VIEW, isTabRoot } from './routes';

/** Bottom navigation, left to right. Add is the centre tab. */
export const NAV_TABS = ['home', 'analytics', 'add', 'transactions', 'profile'] as const;
export type NavTabId = (typeof NAV_TABS)[number];

export function tabRoute(tab: NavTabId): Route {
  return tab === 'analytics' ? { name: 'analytics', view: DEFAULT_ANALYTICS_VIEW } : { name: tab };
}

const SETTINGS_PAGES: ReadonlySet<Route['name']> = new Set(['sync', 'theme', 'security', 'login', 'feedback', 'notification-settings', 'transaction-settings', 'reset', 'delete-account']);

/** Which tab is lit for a route (stacked pages keep the tab they were opened from). */
export function activeNavTab(route: Route, previousTab: NavTabId = 'home'): NavTabId {
  if (isTabRoot(route)) return route.name;
  // Settings pages only ever open from Profile, also from a link or after a reload.
  return SETTINGS_PAGES.has(route.name) ? 'profile' : previousTab;
}

/** Where a tab lies along the bar, in px. Tabs are as wide as their names need. */
export interface TabSlot {
  left: number;
  width: number;
}

const centreOf = (slot: TabSlot): number => slot.left + slot.width / 2;

/** The tab at `x`. */
export function tabAt(x: number, slots: readonly TabSlot[]): number {
  const index = slots.findIndex((slot) => x < slot.left + slot.width);
  return index === -1 ? Math.max(0, slots.length - 1) : index;
}

/** The pill with its centre under the finger, never past the first or last tab. Its width changes from one tab's to the next. */
export function pillUnder(x: number, slots: readonly TabSlot[]): TabSlot {
  const first = slots[0];
  const last = slots[slots.length - 1];
  if (!first || !last) return { left: 0, width: 0 };
  const centre = Math.min(centreOf(last), Math.max(centreOf(first), x));
  const next = Math.max(1, slots.findIndex((slot) => centreOf(slot) >= centre));
  const [a, b] = [slots[next - 1] ?? first, slots[next] ?? last];
  const share = centreOf(b) === centreOf(a) ? 0 : (centre - centreOf(a)) / (centreOf(b) - centreOf(a));
  const width = a.width + (b.width - a.width) * share;
  return { left: centre - width / 2, width };
}
