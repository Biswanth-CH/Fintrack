import { formatPercent } from '../../domain/plans';
import type { MinorUnits } from '../../types/money';
import { formatMoney } from '../../utils/money';
import { compactMoney } from './BarChart';

export interface DonutSlice {
  key: string;
  label: string;
  colorVar: string;
  totalMinor: MinorUnits;
  shareBasisPoints: number;
}

const SIZE = 168;
const STROKE = 24;
const RADIUS = (SIZE - STROKE) / 2;
const LENGTH = 2 * Math.PI * RADIUS;

/** Shares of a whole, with every slice named and valued underneath, so colour is never the only key. */
export function DonutChart({ slices, currency, label }: { slices: DonutSlice[]; currency: string; label: string }) {
  const whole = slices.reduce((sum, slice) => sum + slice.totalMinor, 0);
  let start = 0;
  const arcs = slices.map((slice) => {
    const length = whole > 0 ? (slice.totalMinor / whole) * LENGTH : 0;
    const arc = { slice, start, length };
    start += length;
    return arc;
  });
  return (
    <div className="donut">
      <span className="donut__chart" role="img" aria-label={`${label}: ${slices.map((s) => `${s.label} ${formatPercent(s.shareBasisPoints)}`).join(', ')}`}>
        <svg width={SIZE} height={SIZE} viewBox={`0 0 ${SIZE} ${SIZE}`} aria-hidden="true">
          <g transform={`rotate(-90 ${SIZE / 2} ${SIZE / 2})`}>
            {arcs.map(({ slice, start: from, length }) => (
              <circle key={slice.key} cx={SIZE / 2} cy={SIZE / 2} r={RADIUS} fill="none" stroke={`var(${slice.colorVar})`} strokeWidth={STROKE} strokeDasharray={`${Math.max(slices.length > 1 ? 1 : 0, length - (slices.length > 1 ? 2 : 0))} ${LENGTH}`} strokeDashoffset={-from} />
            ))}
          </g>
        </svg>
        <span className="donut__total" aria-hidden="true">
          <span className="metric__label">Total</span>
          <strong>{compactMoney(whole, currency)}</strong>
        </span>
      </span>
      <ul className="donut__legend">
        {slices.map((slice) => (
          <li key={slice.key} className="donut__item" data-testid="donut-item">
            <span className="chart__swatch" style={{ background: `var(${slice.colorVar})` }} aria-hidden="true" />
            <span className="donut__text">
              <span className="donut__label">{slice.label}</span>
              <span className="donut__share">{formatPercent(slice.shareBasisPoints)}</span>
            </span>
            <span className="donut__value">{formatMoney(slice.totalMinor, currency)}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
