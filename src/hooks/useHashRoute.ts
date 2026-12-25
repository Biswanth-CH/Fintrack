import { useCallback, useEffect, useRef, useState } from 'react';
import { scrollAppToTop } from './useScrollShell';
import type { Route } from '../types/routes';
import { activeNavTab, type NavTabId } from '../utils/navTabs';
import { openingRoute } from '../utils/openingScreen';
import { chainFor, initialChain, isTabRoot, parseHash, planNavigation, routeToHash } from '../utils/routes';

interface HistoryState {
  fintrack: 1;
  chain: string[];
}

function readChain(state: unknown): string[] | null {
  const value = state as Partial<HistoryState> | null;
  return value?.fintrack === 1 && Array.isArray(value.chain) && value.chain.every((item) => typeof item === 'string') ? value.chain : null;
}

const entry = (chain: string[]): HistoryState => ({ fintrack: 1, chain });

/** How a page was reached: by a tap in the app, or by the phone's own Back, which has already shown the move. */
export type Arrival = 'nav' | 'restore';

/** Tab lit for a deep-linked stacked page (accounts live under Profile, transaction pages under Transactions). */
function initialTab(route: Route): NavTabId {
  if (route.name === 'accounts' || route.name === 'account' || route.name === 'account-new') return 'profile';
  if (route.name === 'transaction' || route.name === 'transaction-edit') return 'transactions';
  return activeNavTab(route);
}

/**
 * Hash router with a history stack that mirrors the page hierarchy (adapted from GymTrack):
 * Home is always the bottom entry, a tab sits one level above it, Notifications stack on top of
 * the page that opened them. Switching tabs steps back to the shared page and pushes from there,
 * so the phone's Back button always goes "up" and never through stale tab hops.
 */
export function useHashRoute(userId: string | null) {
  const [{ route, arrival }, setPage] = useState<{ route: Route; arrival: Arrival }>(() => ({ route: openingRoute(userId), arrival: 'nav' }));
  const chainRef = useRef<string[]>(['#/']);
  /** Where an in-progress "step back, then push" navigation must end up. */
  const pendingTarget = useRef<string[] | null>(null);
  /** The app's own Back button is on its way through history (not the phone's swipe). */
  const ownBack = useRef(false);
  const lastTab = useRef<NavTabId>(initialTab(route));

  const show = useCallback((next: Route, how: Arrival = 'nav') => {
    if (isTabRoot(next)) lastTab.current = activeNavTab(next);
    setPage({ route: next, arrival: how });
  }, []);

  useEffect(() => {
    // Seed history once: a deep link (e.g. #/transactions) gets Home beneath it.
    // So does the screen the person chose to open on.
    const linked = parseHash(window.location.hash);
    const chosen = routeToHash(route) !== routeToHash(linked);
    const initial = chosen ? route : linked;
    const hash = routeToHash(initial);
    const existing = readChain(window.history.state);
    if (existing && existing[existing.length - 1] === hash) {
      chainRef.current = existing;
    } else {
      const chain = chosen ? ['#/', hash] : initialChain(initial);
      const base = `${window.location.pathname}${window.location.search}`;
      // Rebuild every level beneath a deep link so Back walks up the hierarchy.
      window.history.replaceState(entry(['#/']), '', `${base}#/`);
      for (let level = 1; level < chain.length; level += 1) {
        window.history.pushState(entry(chain.slice(0, level + 1)), '', `${base}${chain[level] ?? '#/'}`);
      }
      chainRef.current = chain;
    }

    const onPopState = (event: PopStateEvent) => {
      const current = parseHash(window.location.hash);
      let chain = readChain(event.state);
      if (!chain) {
        // A hand-edited hash: adopt it with a sensible chain.
        chain = chainFor(current, chainRef.current);
        window.history.replaceState(entry(chain), '', window.location.href);
      }
      const target = pendingTarget.current;
      pendingTarget.current = null;
      const own = ownBack.current;
      ownBack.current = false;
      if (target) {
        const landed = chain;
        const isPrefix = landed.length <= target.length && landed.every((hash, index) => target[index] === hash);
        if (isPrefix) {
          // Normal case: we stepped back to the shared page; push the rest of the target.
          for (const hash of target.slice(landed.length)) {
            chain = [...chain, hash];
            window.history.pushState(entry(chain), '', hash);
          }
        } else {
          // History beneath did not match (e.g. after a hand-typed URL): land on the target anyway.
          chain = target;
          window.history.replaceState(entry(target), '', target[target.length - 1] ?? '#/');
        }
        chainRef.current = chain;
        show(parseHash(target[target.length - 1] ?? '#/'));
        return;
      }
      chainRef.current = chain;
      show(current, own ? 'nav' : 'restore');
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, [show]);

  const navigate = useCallback(
    (next: Route, options: { replace?: boolean } = {}) => {
      // replace: the new page takes the current page's place (e.g. Add account → the new account).
      const base = options.replace && chainRef.current.length > 1 ? chainRef.current.slice(0, -1) : chainRef.current;
      const target = chainFor(next, pendingTarget.current ?? base);
      // A tap while the last one is still stepping back: just change where it ends up.
      if (pendingTarget.current) {
        pendingTarget.current = target;
        return;
      }
      const plan = planNavigation(chainRef.current, target);
      if (plan.back === 0 && plan.push.length === 0) {
        scrollAppToTop();
        return;
      }
      if (plan.back > 0) {
        pendingTarget.current = target;
        window.history.go(-plan.back);
        return;
      }
      let chain = chainRef.current;
      for (const hash of plan.push) {
        chain = [...chain, hash];
        window.history.pushState(entry(chain), '', hash);
      }
      chainRef.current = chain;
      show(next);
    },
    [show],
  );

  const goBack = useCallback(() => {
    if (chainRef.current.length <= 1) return;
    ownBack.current = true;
    window.history.back();
  }, []);

  return { route, arrival, navigate, goBack, activeTab: activeNavTab(route, lastTab.current) };
}
