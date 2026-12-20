import { useSyncExternalStore } from 'react';
import { themeStore } from '../services/theme';
import type { ThemePreference } from '../types/finance';

export function useThemePreference(): [ThemePreference, (next: ThemePreference) => void] {
  const preference = useSyncExternalStore(themeStore.subscribe, themeStore.getPreference, themeStore.getPreference);
  return [preference, themeStore.setPreference];
}
