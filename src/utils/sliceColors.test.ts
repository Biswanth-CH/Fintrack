import { describe, expect, it } from 'vitest';
import { greenSlices, sliceColors } from './sliceColors';

const order = Array.from({ length: 12 }, (_, i) => `c${i}`);

describe('pie colours', () => {
  it('follow the category, not its size', () => {
    expect(sliceColors(['c0', 'c1', 'c2'], order)).toEqual(['--slice-1', '--slice-2', '--slice-3']);
    expect(sliceColors(['c2', 'c0', 'c1'], order)).toEqual(['--slice-3', '--slice-1', '--slice-2']);
  });

  it('never repeat, keep look-alikes apart and leave the rest grey', () => {
    const colors = sliceColors(['c0', 'c8', 'c6', 'c3', 'c1', 'c9', 'c4', 'other'], order);
    expect(new Set(colors).size).toBe(8);
    expect(colors[7]).toBe('--series-other');
    expect(sliceColors(['c2', 'c1', 'c3'], order)).toEqual(['--slice-3', '--slice-2', '--slice-5']);
    expect(new Set(sliceColors(['none', 'c0', 'c4'], order)).size).toBe(3);
  });

  it('are shades of green for income, as far apart as they can be', () => {
    expect(greenSlices(['a'])).toEqual(['--green-4']);
    expect(greenSlices(['a', 'b', 'other'])).toEqual(['--green-2', '--green-7', '--series-other']);
    for (let n = 2; n <= 7; n += 1) expect(new Set(greenSlices(Array.from({ length: n }, (_, i) => `s${i}`))).size).toBe(n);
  });
});
