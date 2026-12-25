import { describe, expect, it } from 'vitest';
import { placeInDeck } from './cardDeck';

describe('placeInDeck', () => {
  it('rests the chosen card in front, straight and in the middle', () => {
    expect(placeInDeck(0)).toMatchObject({ x: 0, scale: 1, content: 1, visible: 1 });
  });

  it('keeps the others behind, mirrored left and right', () => {
    const [next, before] = [placeInDeck(1), placeInDeck(-1)];
    expect(next.x).toBeCloseTo(-before.x);
    expect(next.layer).toBeLessThan(placeInDeck(0).layer);
    expect(placeInDeck(2).layer).toBeLessThan(next.layer);
    expect(placeInDeck(5).visible).toBe(0);
  });

  it('moves two cards clear of each other while they change places', () => {
    const [out, back] = [placeInDeck(-0.5), placeInDeck(0.5)];
    expect(back.x - out.x).toBeGreaterThan(232 * out.scale * 0.95);
    expect(out.y).toBeLessThan(0);
  });
});
