import { afterEach, describe, expect, it, vi } from 'vitest';
import { normalizeUiPreferences, OPEN_SCREENS } from '../domain/uiPreferences';
import { openingRoute, routeOf } from './openingScreen';

const saved = (openOn: unknown) => vi.stubGlobal('window', { localStorage: { getItem: (key: string) => (key === 'fintrack-ui:me' ? JSON.stringify({ openOn }) : null) } });
afterEach(() => vi.unstubAllGlobals());
const fresh = { hash: '', historyState: null };

describe('opening screen', () => {
  it('starts on the chosen screen', () => {
    saved('cards');
    expect(openingRoute('me', fresh)).toEqual({ name: 'cards' });
    expect(openingRoute('me', { hash: '#/', historyState: null })).toEqual({ name: 'cards' });
  });

  it('leaves reloads, links and other logins alone', () => {
    saved('cards');
    expect(openingRoute('me', { hash: '#/', historyState: { fintrack: 1, chain: ['#/'] } })).toEqual({ name: 'home' });
    expect(openingRoute('me', { hash: '#/budgets', historyState: null })).toEqual({ name: 'budgets' });
    expect(openingRoute('someone else', fresh)).toEqual({ name: 'home' });
    expect(openingRoute(null, fresh)).toEqual({ name: 'home' });
  });

  it('knows every choice, and falls back to Home', () => {
    expect(OPEN_SCREENS.map((screen) => routeOf(screen).name)).toEqual([...OPEN_SCREENS]);
    expect(normalizeUiPreferences({ openOn: 'nowhere' }).openOn).toBe('home');
    expect(normalizeUiPreferences({ openOn: 'goals' }).openOn).toBe('goals');
  });
});
