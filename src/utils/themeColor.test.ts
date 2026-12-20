import { describe, expect, it } from 'vitest';
import { hexToHsv, hsvToHex, hueSatToPoint, pointToHueSat } from './colorWheel';
import { accentStylesheet, contrastRatio, deriveAccentPalette, MIN_CONTRAST, normalizeHexColor } from './themeColor';

describe('custom accent colour (Phase 9)', () => {
  it('normalises HEX input', () => {
    expect(normalizeHexColor('3b82f6')).toBe('#3B82F6');
    expect(normalizeHexColor(' #abcdef ')).toBe('#ABCDEF');
    expect(normalizeHexColor('#abc')).toBeNull();
    expect(normalizeHexColor('red')).toBeNull();
    expect(normalizeHexColor(null)).toBeNull();
  });

  it('keeps any colour readable in both modes (4.5:1 on the cards and the page)', () => {
    for (const hex of ['#000000', '#FFFFFF', '#777777', '#FFFF00', '#0000FF', '#3B82F6', '#F43F5E', '#14B8A6', '#1A1A2E']) {
      const dark = deriveAccentPalette(hex, 'dark');
      const light = deriveAccentPalette(hex, 'light');
      expect(contrastRatio(dark.brand, '#1D222A')).toBeGreaterThanOrEqual(MIN_CONTRAST);
      expect(contrastRatio(dark.brand, '#0B0D10')).toBeGreaterThanOrEqual(MIN_CONTRAST);
      expect(contrastRatio(light.brand, '#FFFFFF')).toBeGreaterThanOrEqual(MIN_CONTRAST);
      expect(contrastRatio(light.brand, '#F4F6F8')).toBeGreaterThanOrEqual(MIN_CONTRAST);
      // Text on a filled button is readable too.
      expect(contrastRatio(dark.brand, dark.brandInk)).toBeGreaterThanOrEqual(MIN_CONTRAST);
      expect(contrastRatio(light.brand, light.brandInk)).toBeGreaterThanOrEqual(MIN_CONTRAST);
    }
  });

  it('keeps a colour that already reads as chosen', () => {
    const p = deriveAccentPalette('#60A5FA', 'dark');
    expect(p.brand).toBe('#60A5FA');
    expect(p.adjusted).toBe(false);
    expect(deriveAccentPalette('#60A5FA', 'light').adjusted).toBe(true);
  });

  it('builds one stylesheet for both modes, and none for the default', () => {
    const css = accentStylesheet('#8B5CF6');
    expect(css).toContain("html:root[data-color-scheme='light']");
    expect(css).toContain('--color-brand-rgb:');
    expect(accentStylesheet(null)).toBe('');
    // Same character set index.html accepts before first paint.
    expect(/^[\w\s:;,#().'=[\]{}-]*$/.test(css)).toBe(true);
  });

  it('colour wheel maths round-trips', () => {
    expect(hsvToHex({ h: 0, s: 1, v: 1 })).toBe('#FF0000');
    expect(hsvToHex({ h: 120, s: 1, v: 1 })).toBe('#00FF00');
    const hsv = hexToHsv('#3B82F6');
    expect(hsvToHex(hsv)).toBe('#3B82F6');
    const point = hueSatToPoint(90, 1, 100);
    const back = pointToHueSat(point.x, point.y, 100);
    expect(back.h).toBeCloseTo(90, 0);
    expect(back.s).toBeCloseTo(1, 5);
    expect(pointToHueSat(500, 0, 100).s).toBe(1);
  });
});
