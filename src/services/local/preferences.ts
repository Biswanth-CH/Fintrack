import type { ThemePreference } from '../../types/finance';
import { DEFAULT_THEME } from '../../utils/theme';

/**
 * Device-local preferences (work offline, survive reloads). localStorage is right for a few
 * small values read before first paint; financial data goes to IndexedDB (Phase 8).
 * The theme is also saved to the user's profile (Phase 1) so it follows them to other devices;
 * this local copy is what applies instantly and offline.
 */

/** Read by the inline script in index.html too — keep the key in sync. */
export const THEME_STORAGE_KEY = 'fintrack-theme';

/** How "System" is kept here. Older versions wrote "system" for everyone who never chose. */
const FOLLOWS_DEVICE = 'device';

export function readThemePreference(): ThemePreference {
  try {
    const value = window.localStorage.getItem(THEME_STORAGE_KEY);
    if (value === FOLLOWS_DEVICE) return 'system';
    return value === 'light' || value === 'dark' ? value : DEFAULT_THEME;
  } catch {
    return DEFAULT_THEME;
  }
}

export function writeThemePreference(preference: ThemePreference): void {
  try {
    window.localStorage.setItem(THEME_STORAGE_KEY, preference === 'system' ? FOLLOWS_DEVICE : preference);
  } catch {
    // Storage blocked (private mode): the choice still applies for this session.
  }
}
