import { describe, expect, it } from 'vitest';
import { dragPlace, placeInDeck, swipeEnd } from './cardDeck';

const size = { card: 204, room: 77 };
const outer = (offset: number) => {
  const { x, scale } = placeInDeck(offset, size);
  return Math.abs(x) + (size.card * scale) / 2;
};

describe('placeInDeck', () => {
  it('rests the chosen card in front, straight and in the middle', () => {
    expect(placeInDeck(0, size)).toMatchObject({ x: 0, scale: 1, content: 1, side: 0, visible: 1 });
  });

  it('shows enough of the neighbours to read and tap them, inside the stack', () => {
    expect(placeInDeck(1, size).x).toBeCloseTo(-placeInDeck(-1, size).x);
    expect(placeInDeck(1, size)).toMatchObject({ content: 0, side: 1 });
    expect(outer(1) - size.card / 2).toBeGreaterThan(60);
    expect(outer(2)).toBeGreaterThan(outer(1));
    expect(outer(2)).toBeLessThanOrEqual(size.card / 2 + size.room);
    expect(placeInDeck(2, size).layer).toBeLessThan(placeInDeck(1, size).layer);
    expect(placeInDeck(5, size).visible).toBe(0);
  });

  it('moves two cards clear of each other while they change places', () => {
    const [out, back] = [placeInDeck(-0.5, size), placeInDeck(0.5, size)];
    expect(back.x - out.x).toBeGreaterThan(size.card * out.scale * 0.95);
    expect(out.y).toBeLessThan(0);
  });
});

describe('swipeEnd', () => {
  it('moves one card, however hard or long the swipe', () => {
    expect(swipeEnd(2, 2.2, 3, 9)).toBe(3);
    expect(swipeEnd(2, 3.4, 20, 9)).toBe(3);
    expect(swipeEnd(2, 1.8, -20, 9)).toBe(1);
    expect(swipeEnd(5, 2.9, 0, 9)).toBe(4);
    expect(dragPlace(2, 5, 9)).toBeLessThan(3.5);
    expect(dragPlace(2, 2.6, 9)).toBe(2.6);
    expect(dragPlace(0, -2, 9)).toBeGreaterThan(-0.5);
  });

  it('goes back after a small, slow move', () => {
    expect(swipeEnd(2, 2.15, 0, 9)).toBe(2);
    expect(swipeEnd(2, 2.4, 0, 9)).toBe(3);
  });

  it('stays when flicked back, and inside the stack', () => {
    expect(swipeEnd(2, 2.6, -4, 9)).toBe(2);
    expect(swipeEnd(0, -0.1, -5, 9)).toBe(0);
    expect(swipeEnd(9, 9.1, 5, 9)).toBe(9);
  });
});
