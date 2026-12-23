import { describe, expect, it } from 'vitest';
import { reuse } from './reuse';

describe('reuse', () => {
  it('keeps the old object when nothing changed', () => {
    const old = [{ id: 'a', n: 1, primary: { minor: 5 } }, { id: 'b', n: 2, primary: null }];
    expect(reuse(old, structuredClone(old))).toBe(old);
  });

  it('renews only what changed', () => {
    const old = [{ id: 'a', n: 1 }, { id: 'b', n: 2 }];
    const next = reuse(old, [{ id: 'new', n: 9 }, { id: 'a', n: 1 }, { id: 'b', n: 3 }]);
    expect(next).toEqual([{ id: 'new', n: 9 }, { id: 'a', n: 1 }, { id: 'b', n: 3 }]);
    expect(next[1]).toBe(old[0]);
    expect(next[2]).not.toBe(old[1]);
  });

  it('always equals the new value', () => {
    const cases: [unknown, unknown][] = [[[1, 2], [1]], [[], []], [null, { a: 1 }], [{ a: 1 }, null], [{ a: 1, b: 2 }, { a: 1 }], [{ a: undefined }, { b: undefined }], [[1], { 0: 1 }], [{ id: 1 }, [{ id: 1 }]], [[{ id: 1 }, { id: 1, x: 2 }], [{ id: 1, x: 3 }]]];
    for (const [previous, next] of cases) expect(reuse(previous, next)).toStrictEqual(next);
  });
});
