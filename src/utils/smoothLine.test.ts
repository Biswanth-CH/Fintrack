import { describe, expect, it } from 'vitest';
import { areaUnder, smoothLine, type LinePoint } from './smoothLine';

/** Heights along the drawn curve. */
function heights(path: string): number[] {
  const numbers = path.match(/-?\d+(\.\d+)?/g)!.map(Number);
  const out: number[] = [];
  let y = numbers[1]!;
  for (let i = 2; i + 5 < numbers.length; i += 6) {
    const [, a, , b, , end] = numbers.slice(i, i + 6) as [number, number, number, number, number, number];
    for (let t = 0; t <= 1; t += 0.05) out.push((1 - t) ** 3 * y + 3 * (1 - t) ** 2 * t * a + 3 * (1 - t) * t ** 2 * b + t ** 3 * end);
    y = end;
  }
  return out;
}

const at = (...ys: number[]): LinePoint[] => ys.map((y, x) => ({ x: x * 10, y }));

describe('smooth line', () => {
  it('goes through every point, in curves only', () => {
    const path = smoothLine(at(100, 20, 80));
    expect(path).toMatch(/^M0 100C/);
    expect(path).toContain('10 20C');
    expect(path).toMatch(/20 80$/);
    expect(path).not.toContain('L');
  });
  it('never leaves the values it joins', () => {
    for (const ys of [[100, 100, 0, 100, 100], [0, 90, 100, 100, 5], [50, 0, 0, 0, 100]]) {
      const drawn = heights(smoothLine(at(...ys)));
      expect(Math.min(...drawn)).toBeGreaterThanOrEqual(Math.min(...ys) - 0.01);
      expect(Math.max(...drawn)).toBeLessThanOrEqual(Math.max(...ys) + 0.01);
    }
  });
  it('fills down to the line at the bottom, and has nothing to fill for one point', () => {
    expect(areaUnder(at(10, 20), 100)).toMatch(/L10 100L0 100Z$/);
    expect(areaUnder(at(10), 100)).toBe('');
    expect(smoothLine([])).toBe('');
  });
});
