import type { ThemePreference } from '../types/finance';

export type ColorScheme = 'light' | 'dark';

export const THEME_PREFERENCES: ReadonlyArray<{ value: ThemePreference; label: string }> = [
  { value: 'light', label: 'Light' },
  { value: 'dark', label: 'Dark' },
  { value: 'system', label: 'System' },
];

export function isThemePreference(value: unknown): value is ThemePreference {
  return value === 'light' || value === 'dark' || value === 'system';
}

/** "System" follows the device; anything unknown falls back to System. */
export function resolveColorScheme(preference: unknown, systemPrefersDark: boolean): ColorScheme {
  const pref = isThemePreference(preference) ? preference : 'system';
  if (pref === 'system') return systemPrefersDark ? 'dark' : 'light';
  return pref;
}

/** Browser chrome colour per scheme (matches --color-bg in styles/tokens.css). */
export const THEME_COLOR: Record<ColorScheme, string> = { light: '#f4f6f8', dark: '#0b0d10' };
