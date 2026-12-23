/**
 * `next`, but with every part that equals `previous` replaced by the old object. A reload that brought
 * nothing new then changes no reference, so no screen draws again for it.
 */
export function reuse<T>(previous: T, next: T): T {
  if (Object.is(previous, next)) return previous;
  if (typeof previous !== 'object' || typeof next !== 'object' || previous === null || next === null) return next;
  if (Array.isArray(previous) !== Array.isArray(next)) return next;
  if (Array.isArray(previous) && Array.isArray(next)) {
    // Rows are matched by id, so one new row at the top doesn't renew all the others.
    const byId = new Map<unknown, unknown>(previous.flatMap((item: unknown) => (idOf(item) === undefined ? [] : [[idOf(item), item] as const])));
    const merged = next.map((item: unknown, index) => reuse(byId.get(idOf(item)) ?? (previous[index] as unknown), item));
    return (merged.length === previous.length && merged.every((item, index) => Object.is(item, previous[index])) ? previous : merged) as T;
  }
  const before = previous as Record<string, unknown>;
  const after = next as Record<string, unknown>;
  const keys = Object.keys(after);
  const merged: Record<string, unknown> = {};
  let same = keys.length === Object.keys(before).length;
  for (const key of keys) {
    merged[key] = reuse(before[key], after[key]);
    if (!(key in before) || !Object.is(merged[key], before[key])) same = false;
  }
  return (same ? before : merged) as T;
}

function idOf(item: unknown): unknown {
  return typeof item === 'object' && item !== null && 'id' in item ? item.id : undefined;
}
