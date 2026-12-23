import { describe, expect, it } from 'vitest';
import { lastTap, pressScale } from './press';

describe('press feedback', () => {
  it('gives small buttons more than wide rows, always only a little', () => {
    expect(pressScale(40)).toBe(0.92);
    expect(pressScale(140)).toBeCloseTo(0.95);
    expect(pressScale(1000)).toBe(0.985);
    expect(pressScale(0)).toBe(0.92);
  });

  it('knows no tap before the first one', () => {
    expect(lastTap(0)).toBeNull();
  });
});
