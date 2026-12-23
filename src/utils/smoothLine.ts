export interface LinePoint {
  x: number;
  y: number;
}

/**
 * A soft curve through every point (monotone cubic, Fritsch and Carlson). Between two points it never
 * goes above or below them, so it can't show a value that isn't there, such as less than zero.
 */
export function smoothLine(points: readonly LinePoint[]): string {
  const [first] = points;
  if (!first) return '';
  const n = (value: number) => Number(value.toFixed(2));
  let path = `M${n(first.x)} ${n(first.y)}`;
  if (points.length === 1) return path;
  const widths = points.slice(1).map((point, i) => point.x - points[i]!.x);
  const slopes = points.slice(1).map((point, i) => (point.y - points[i]!.y) / widths[i]!);
  const tangents = points.map((_, i) => {
    const before = slopes[i - 1];
    const after = slopes[i];
    if (before === undefined || after === undefined) return before ?? after ?? 0;
    if (before * after <= 0) return 0;
    const [a, b] = [widths[i - 1]!, widths[i]!];
    return (3 * (a + b)) / ((2 * b + a) / before + (b + 2 * a) / after);
  });
  for (let i = 0; i < points.length - 1; i += 1) {
    const [from, to, third] = [points[i]!, points[i + 1]!, widths[i]! / 3];
    path += `C${n(from.x + third)} ${n(from.y + tangents[i]! * third)} ${n(to.x - third)} ${n(to.y - tangents[i + 1]! * third)} ${n(to.x)} ${n(to.y)}`;
  }
  return path;
}

/** The space between the curve and the line at `base`. */
export function areaUnder(points: readonly LinePoint[], base: number): string {
  if (points.length < 2) return '';
  return `${smoothLine(points)}L${points[points.length - 1]!.x} ${base}L${points[0]!.x} ${base}Z`;
}
