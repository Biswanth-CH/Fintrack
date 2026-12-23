import type { OpenScreen } from '../domain/uiPreferences';
import { readUiPreferences } from '../services/local/uiPreferences';
import type { Route } from '../types/routes';
import { parseHash } from './routes';

/**
 * The page to start on. A fresh opening has no page in its address and no history of ours, and starts on
 * the screen the person chose. A reload keeps its page, and a link opens its own.
 */
export function openingRoute(userId: string | null, address: { hash: string; historyState: unknown } = { hash: window.location.hash, historyState: window.history.state as unknown }): Route {
  const { hash, historyState } = address;
  if ((hash !== '' && hash !== '#/' && hash !== '#') || historyState !== null || !userId) return parseHash(hash);
  return routeOf(readUiPreferences(userId).openOn);
}

export const routeOf = (screen: OpenScreen): Route => parseHash(screen === 'home' ? '#/' : `#/${screen}`);
