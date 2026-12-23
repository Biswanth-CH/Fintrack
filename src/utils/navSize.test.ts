import { describe, expect, it } from 'vitest';
import { nextNavSize, type NavScroll } from './navSize';

const scroll = (tops: number[], end = 2000, still = false) =>
  tops.reduce<NavScroll[]>((states, top) => [...states, nextNavSize(states[states.length - 1] ?? { top: 0, turn: 0, compact: false }, top, end, still)], []).map((state) => state.compact);

describe('tab bar size', () => {
  it('shrinks on the way down, grows on the way up and at both ends', () => {
    expect(scroll([10, 20, 30, 60])).toEqual([false, false, false, true]);
    expect(scroll([40, 120, 200, 195, 180, 100])).toEqual([true, true, true, true, false, false]);
    expect(scroll([300, 600, 900, 1200, 1500, 1800, 1990])).toEqual([true, true, true, true, true, true, false]);
  });

  it('ignores small movements, jumps, short pages and forms', () => {
    expect(scroll([100, 200, 197, 200, 196])).toEqual([true, true, true, true, true]);
    expect(scroll([1200])).toEqual([false]);
    expect(scroll([10, 20], 30)).toEqual([false, false]);
    expect(scroll([100, 200], 2000, true)).toEqual([false, false]);
  });
});
