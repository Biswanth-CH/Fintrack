import type { ThemePreference } from '../types/finance';
import { DEFAULT_THEME, THEME_COLOR, resolveColorScheme, type ColorScheme } from '../utils/theme';
import { readThemePreference, writeThemePreference } from './local/preferences';

/**
 * Applies Light / Dark / System to `<html data-color-scheme="…">` and the browser's
 * theme-color, follows the device while on System, and notifies subscribers.
 */

const listeners = new Set<() => void>();
let preference: ThemePreference = typeof window === 'undefined' ? DEFAULT_THEME : readThemePreference();

function systemPrefersDark(): boolean {
  try {
    return window.matchMedia('(prefers-color-scheme: dark)').matches;
  } catch {
    return true;
  }
}

export function currentColorScheme(): ColorScheme {
  return resolveColorScheme(preference, systemPrefersDark());
}

function apply(): void {
  if (typeof document === 'undefined') return;
  const scheme = currentColorScheme();
  document.documentElement.dataset.colorScheme = scheme;
  document.documentElement.style.colorScheme = scheme;
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', THEME_COLOR[scheme]);
  listeners.forEach((listener) => listener());
}

export const themeStore = {
  subscribe(listener: () => void): () => void {
    listeners.add(listener);
    return () => listeners.delete(listener);
  },
  getPreference(): ThemePreference {
    return preference;
  },
  setPreference(next: ThemePreference): void {
    preference = next;
    writeThemePreference(next);
    apply();
  },
};

if (typeof window !== 'undefined') {
  try {
    window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => {
      if (preference === 'system') apply();
    });
  } catch {
    // Old browsers: the choice still applies, System just won't live-update.
  }
  // Another tab changed the theme.
  window.addEventListener('storage', () => {
    preference = readThemePreference();
    apply();
  });
  apply();
}
