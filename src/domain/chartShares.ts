/** What the percentages of a chart over time are of: everything in the chart, or the income of the same day, week or month. */
export type ShareOf = 'total' | 'income';

type Values = Record<string, number>;
const TEN_THOUSAND = 10_000;

/** `part` in basis points of `whole`. Null where there is nothing to be a share of. */
export function shareOf(part: number, whole: number): number | null {
  return whole > 0 ? Math.round((part / whole) * TEN_THOUSAND) : null;
}

/**
 * One list of values for each bar, as basis points. Bars that add up to something are a share of it.
 * Income beside expense, and what was saved, are more than one thing or can be below zero: those are a
 * share of the income of their own month, as in the summary. Null where a month had none.
 */
export function chartShares(points: readonly { values: Values }[], keys: readonly string[], of: ShareOf): Record<string, number | null>[] {
  const total = points.reduce((sum, point) => sum + keys.reduce((all, key) => all + (point.values[key] ?? 0), 0), 0);
  return points.map(({ values }) => Object.fromEntries(keys.map((key) => [key, shareOf(values[key] ?? 0, of === 'income' ? (values['income'] ?? 0) : total)])));
}
