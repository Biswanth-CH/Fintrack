import { describe, expect, it } from 'vitest';
import { bounceFrom, bounceSize, navRest, navScale, navScroll, springStep, type NavScroll, type Spring } from './navSize';

/** Scrolls from `from` to `to` at `speed` px per ms, one event per frame. */
function scroll(from: number, to: number, speed: number, end = 2000, start: NavScroll = navRest(from, end, 0)) {
  let state = start;
  const sizes: number[] = [];
  const arrivals: number[] = [];
  let at = start.trail[start.trail.length - 1]?.at ?? 0;
  for (let top = from; top !== to; ) {
    at += 16;
    top = to > from ? Math.min(to, top + speed * 16) : Math.max(to, top - speed * 16);
    const next = navScroll(state, top, end, at);
    state = next.state;
    sizes.push(state.small);
    if (next.arrival !== null) arrivals.push(next.arrival);
  }
  return { state, sizes, arrivals };
}

describe('tab bar size', () => {
  it('waits a little, then follows the distance, whatever the speed', () => {
    expect(scroll(0, 24, 0.1).state.small).toBe(0);
    for (const speed of [0.05, 0.5, 2]) expect(scroll(0, 94, speed).state.small).toBeCloseTo(0.5, 5);
    expect(scroll(0, 400, 1).state.small).toBe(1);
    const { sizes } = scroll(0, 164, 0.1);
    expect(Math.max(...sizes.map((size, i) => size - (sizes[i - 1] ?? 0)))).toBeLessThan(0.02);
  });

  it('stays where the scroll stops and grows on the way up', () => {
    const half = scroll(500, 594, 0.5).state;
    expect(half.small).toBeCloseTo(0.5, 5);
    expect(navScroll(half, 594, 2000, 9000).state.small).toBeCloseTo(0.5, 5);
    expect(scroll(594, 584, 0.5, 2000, half).state.small).toBeCloseTo(0.5, 5);
    expect(scroll(594, 547, 0.5, 2000, half).state.small).toBeCloseTo(0.25, 5);
    expect(scroll(1000, 0, 1).state.small).toBe(0);
  });

  it('is full size at the end and reports the speed there once', () => {
    for (const speed of [0.2, 1, 4]) {
      const { state, arrivals } = scroll(1000, 2000, speed);
      expect(state.small).toBe(0);
      expect(arrivals).toHaveLength(1);
      expect(arrivals[0]).toBeCloseTo(speed, 1);
    }
  });

  it('is done on arrival: the last px change nothing', () => {
    const near = navScroll(scroll(1000, 1980, 1).state, 1999, 2000, 9000);
    expect(near.arrival).not.toBeNull();
    expect(near.state.small).toBe(0);
    expect(navScroll(near.state, 2000, 2000, 9016)).toMatchObject({ arrival: null, state: { small: 0 } });
  });

  it('ignores the spring back of iOS, jumps, short pages and pages that shrink', () => {
    let { state } = scroll(1000, 2000, 3);
    for (const top of [2040, 2060, 2030, 2004, 2000, 1998, 2000]) {
      const next = navScroll(state, top, 2000, 9000);
      expect(next.arrival).toBeNull();
      expect(next.state.small).toBe(0);
      state = next.state;
    }
    expect(navScroll(navRest(0, 2000, 0), 2000, 2000, 16)).toMatchObject({ arrival: null, state: { small: 0 } });
    expect(Math.max(...scroll(0, 150, 0.5, 150).sizes)).toBe(0);
    expect(navScroll(navRest(500, 2000, 0), 510, 510, 16).arrival).toBeNull();
  });

  it('bounces harder the faster it arrives, within a limit', () => {
    expect(bounceSize(0.05)).toBe(0);
    const swing = [0.2, 1, 4, 50].map(bounceSize);
    expect(swing).toEqual([...swing].sort((a, b) => a - b));
    expect(swing[0]).toBeLessThan(0.005);
    expect(swing[3]).toBeLessThanOrEqual(0.05);
    for (const size of [1, 0.9, navScale(1)]) {
      let spring: Spring = bounceFrom({ size, speed: 0 }, 0.04);
      let peak = 0;
      for (let ms = 0; ms < 600; ms += 16) {
        spring = springStep(spring, 1, 'bounce', 16);
        peak = Math.max(peak, spring.size);
      }
      expect(peak).toBeCloseTo(1.04, 2);
      expect(spring.size).toBeCloseTo(1, 2);
    }
  });
});
