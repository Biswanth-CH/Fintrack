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

/** Until someone chooses, whatever their phone is set to. */
export const DEFAULT_THEME: ThemePreference = 'dark';

/** A profile says "system" from the start, so that counts only once it was picked by hand. */
export function chosenTheme(saved: ThemePreference, followsDevice: boolean): ThemePreference {
  return saved === 'system' && !followsDevice ? DEFAULT_THEME : saved;
}

/** "System" follows the device; anything unknown falls back to the default. */
export function resolveColorScheme(preference: unknown, systemPrefersDark: boolean): ColorScheme {
  const pref = isThemePreference(preference) ? preference : DEFAULT_THEME;
  if (pref === 'system') return systemPrefersDark ? 'dark' : 'light';
  return pref;
}

/** Browser chrome colour per scheme (matches --color-bg in styles/tokens.css). */
export const THEME_COLOR: Record<ColorScheme, string> = { light: '#eceff3', dark: '#07090c' };
