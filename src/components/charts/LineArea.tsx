import { useId } from 'react';
import { areaUnder, smoothLine } from '../../utils/smoothLine';

/** A soft line for each series over a tint of its own colour that fades to nothing. Points sit in the middle of equal columns. Stretches to its box. */
export function LineArea({ lines, height, zero, picked = null }: { lines: readonly { key: string; colorVar: string; ys: readonly number[] }[]; height: number; /** Where the line of zero is, from the top. */ zero: number; picked?: number | null }) {
  const id = useId().replace(/:/g, '');
  return (
    <>
      <svg className="line-area" viewBox={`0 0 100 ${height}`} preserveAspectRatio="none" style={{ height }} aria-hidden="true" data-testid="line-area">
        {lines.map(({ key, colorVar, ys }) => {
          const points = ys.map((y, index) => ({ x: ((index + 0.5) / ys.length) * 100, y }));
          return (
            <g key={key} style={{ color: `var(${colorVar})` }}>
              <linearGradient id={`${id}-${key}`} gradientUnits="userSpaceOnUse" x1="0" x2="0" y1={Math.min(...ys, zero)} y2={Math.max(...ys, zero)}>
                <stop offset="0" stopColor="currentColor" stopOpacity={0.34} />
                <stop offset="1" stopColor="currentColor" stopOpacity={0.03} />
              </linearGradient>
              <path d={areaUnder(points, zero)} fill={`url(#${id}-${key})`} />
              <path d={smoothLine(points)} className="line-area__line" vectorEffect="non-scaling-stroke" />
            </g>
          );
        })}
      </svg>
      {lines.flatMap(({ key, colorVar, ys }) =>
        ys.map((y, index) => (index === picked || ys.length === 1) && <span key={`${key}-${index}`} className="line-area__dot" style={{ left: `${((index + 0.5) / ys.length) * 100}%`, top: y, background: `var(${colorVar})` }} aria-hidden="true" />),
      )}
    </>
  );
}
