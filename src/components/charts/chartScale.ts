/** A round number at or above `value` for the top of an axis. */
export function niceMax(value: number): number {
  if (value <= 0) return 1;
  const exp = 10 ** Math.floor(Math.log10(value));
  const n = value / exp;
  const step = n <= 1 ? 1 : n <= 2 ? 2 : n <= 2.5 ? 2.5 : n <= 5 ? 5 : 10;
  return step * exp;
}

/** Keeps the tooltip inside the card: centred on the point, or pinned to the near edge. */
export function tooltipStyle(centre: number): { left?: string; right?: string; transform?: string } {
  if (centre < 25) return { left: '0', transform: 'none' };
  if (centre > 75) return { right: '0', transform: 'none' };
  return { left: `${centre}%` };
}
