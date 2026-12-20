import type { ThemePreference } from '../../types/finance';
import { isThemePreference } from '../../utils/theme';

/**
 * Device-local preferences (work offline, survive reloads). localStorage is right for a few
 * small values read before first paint; financial data goes to IndexedDB (Phase 8).
 * The theme is also saved to the user's profile (Phase 1) so it follows them to other devices;
 * this local copy is what applies instantly and offline.
 */

/** Read by the inline script in index.html too — keep the key in sync. */
export const THEME_STORAGE_KEY = 'fintrack-theme';

export function readThemePreference(): ThemePreference {
  try {
    const value = window.localStorage.getItem(THEME_STORAGE_KEY);
    return isThemePreference(value) ? value : 'system';
  } catch {
    return 'system';
  }
}

export function writeThemePreference(preference: ThemePreference): void {
  try {
    window.localStorage.setItem(THEME_STORAGE_KEY, preference);
  } catch {
    // Storage blocked (private mode): the choice still applies for this session.
  }
}
