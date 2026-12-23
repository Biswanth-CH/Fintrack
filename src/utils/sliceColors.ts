/** Colours of the things compared in a chart (--slice-1 … --slice-8 in tokens.css), checked for colour-blind readers in this order. */
export const SLICE_COLORS = 8;
/** Pairs too alike to touch each other: orange and yellow, orange and red, magenta and red, aqua and green, blue and violet. */
const ALIKE = ['1,3', '1,7', '4,7', '2,5', '0,6'];
const alike = (a: number, b: number) => ALIKE.includes(a < b ? `${a},${b}` : `${b},${a}`);

/**
 * A colour for each slice. A category keeps the colour of its place in `order` (all categories, oldest
 * first), whatever its size this month. It takes another only when that one is in use or too close to
 * the slice beside it.
 */
export function sliceColors(slices: readonly string[], order: readonly string[]): string[] {
  const used: number[] = [];
  slices.forEach((key, index) => {
    if (key === 'other') return void used.push(-1);
    const place = order.indexOf(key);
    const first = (place < 0 ? order.length + index : place) % SLICE_COLORS;
    const free = Array.from({ length: SLICE_COLORS }, (_, step) => (first + step) % SLICE_COLORS).filter((slot) => !used.includes(slot));
    const beside = [used[index - 1], index === slices.length - 1 ? used[0] : undefined].filter((slot) => slot !== undefined);
    used.push(free.find((slot) => !beside.some((other) => alike(slot, other))) ?? free[0] ?? -1);
  });
  return used.map((slot) => (slot < 0 ? '--series-other' : `--slice-${slot + 1}`));
}

/** Shades of green for the slices of an income pie: a plain green for one, spread far apart for a few. The palest and darkest only when all seven are needed. */
export function greenSlices(slices: readonly string[]): string[] {
  const named = slices.filter((key) => key !== 'other').length;
  const first = named > 6 ? 1 : 2;
  return slices.map((key, index) => (key === 'other' ? '--series-other' : `--green-${named === 1 ? 4 : first + Math.round((index * (SLICE_COLORS - 1 - first)) / (named - 1))}`));
}

/** Colour of an amount written on that colour. */
export function sliceInk(color: string): string {
  return color.startsWith('--slice-') ? color.replace('--slice-', '--slice-ink-') : '--series-ink-1';
}

/** Oldest first: the order colours are given out in, so a new category or account never changes the others. */
export function byAge(items: readonly { id: string; createdAt: string }[]): string[] {
  return [...items].sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id)).map((item) => item.id);
}
