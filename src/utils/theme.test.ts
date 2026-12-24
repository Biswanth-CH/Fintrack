import { describe, expect, it } from 'vitest';
import { chosenTheme, isThemePreference, resolveColorScheme } from './theme';

describe('theme preference', () => {
  it('Light and Dark are fixed; System follows the device', () => {
    expect(resolveColorScheme('light', true)).toBe('light');
    expect(resolveColorScheme('dark', false)).toBe('dark');
    expect(resolveColorScheme('system', true)).toBe('dark');
    expect(resolveColorScheme('system', false)).toBe('light');
  });

  it('unknown stored values are dark, also on a light phone', () => {
    expect(isThemePreference('sepia')).toBe(false);
    expect(resolveColorScheme('sepia', false)).toBe('dark');
    expect(resolveColorScheme(null, false)).toBe('dark');
  });

  it('starts dark, and follows the device only when that was picked by hand', () => {
    expect(chosenTheme('system', false)).toBe('dark');
    expect(chosenTheme('system', true)).toBe('system');
    expect(chosenTheme('light', false)).toBe('light');
    expect(chosenTheme('dark', true)).toBe('dark');
  });
});
