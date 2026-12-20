import { describe, expect, it } from 'vitest';
import { isThemePreference, resolveColorScheme } from './theme';

describe('theme preference', () => {
  it('Light and Dark are fixed; System follows the device', () => {
    expect(resolveColorScheme('light', true)).toBe('light');
    expect(resolveColorScheme('dark', false)).toBe('dark');
    expect(resolveColorScheme('system', true)).toBe('dark');
    expect(resolveColorScheme('system', false)).toBe('light');
  });

  it('unknown stored values fall back to System', () => {
    expect(isThemePreference('sepia')).toBe(false);
    expect(resolveColorScheme('sepia', false)).toBe('light');
    expect(resolveColorScheme(null, true)).toBe('dark');
  });
});
