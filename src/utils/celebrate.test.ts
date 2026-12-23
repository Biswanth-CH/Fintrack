import { describe, expect, it } from 'vitest';
import { confettiPlan, petalPlan } from './celebrate';

describe('celebration', () => {
  it('throws confetti upwards first, then lets it fall', () => {
    const pieces = confettiPlan(70);
    expect(pieces).toHaveLength(70);
    expect(pieces.filter((p) => p.dy < 0).length).toBeGreaterThan(60);
    expect(pieces.every((p) => p.fall > 0)).toBe(true);
  });

  it('spreads petals over the whole width and is over within six seconds', () => {
    const petals = petalPlan(26);
    expect(petals.every((p) => p.startX >= 0 && p.startX < 1 && p.delay + p.duration < 6000)).toBe(true);
  });
});
