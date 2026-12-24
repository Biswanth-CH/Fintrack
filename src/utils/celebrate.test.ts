import { describe, expect, it } from 'vitest';
import { confettiPlan } from './celebrate';

describe('celebration', () => {
  it('throws confetti upwards first, then lets it fall', () => {
    const pieces = confettiPlan(70);
    expect(pieces).toHaveLength(70);
    expect(pieces.filter((p) => p.dy < 0).length).toBeGreaterThan(60);
    expect(pieces.every((p) => p.fall > 0)).toBe(true);
  });
});
