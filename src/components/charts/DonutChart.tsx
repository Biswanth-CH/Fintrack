import { formatPercent } from '../../domain/plans';
import type { MinorUnits } from '../../types/money';
import type { Scale } from './scale';

export interface DonutSlice {
  key: string;
  label: string;
  colorVar: string;
  totalMinor: MinorUnits;
  shareBasisPoints: number;
}

const SIZE = 156;
const STROKE = 22;
const RADIUS = (SIZE - STROKE) / 2;
const LENGTH = 2 * Math.PI * RADIUS;

/** Shares of a whole, with every slice named and valued underneath, so colour is never the only key. A slice, or its name, can be picked. */
export function DonutChart({ slices, scale, label, picked, onPick }: { slices: DonutSlice[]; scale: Scale; label: string; picked: string | null; onPick: (key: string) => void }) {
  const whole = slices.reduce((sum, slice) => sum + slice.totalMinor, 0);
  let start = 0;
  const arcs = slices.map((slice) => {
    const length = whole > 0 ? (slice.totalMinor / whole) * LENGTH : 0;
    const arc = { slice, start, length };
    start += length;
    return arc;
  });
  return (
    <div className={`donut${picked === null ? '' : ' has-pick'}`}>
      <span className="donut__chart" role="img" aria-label={`${label}: ${slices.map((s) => `${s.label} ${formatPercent(s.shareBasisPoints)}`).join(', ')}`}>
        <svg width={SIZE} height={SIZE} viewBox={`0 0 ${SIZE} ${SIZE}`} aria-hidden="true">
          <g transform={`rotate(-90 ${SIZE / 2} ${SIZE / 2})`}>
            {arcs.map(({ slice, start: from, length }) => (
              <circle key={slice.key} className={`donut__slice${picked === slice.key ? ' is-picked' : ''}`} onClick={() => onPick(slice.key)} data-testid="donut-slice" cx={SIZE / 2} cy={SIZE / 2} r={RADIUS} fill="none" stroke={`var(${slice.colorVar})`} strokeWidth={STROKE} strokeDasharray={`${Math.max(slices.length > 1 ? 1 : 0, length - (slices.length > 1 ? 2 : 0))} ${LENGTH}`} strokeDashoffset={-from} />
            ))}
          </g>
        </svg>
        <span className="donut__total" aria-hidden="true">
          <span className="metric__label">Total</span>
          <strong>{scale.compact(whole)}</strong>
        </span>
      </span>
      <ul className="donut__legend">
        {slices.map((slice) => (
          <li key={slice.key}>
            <button type="button" className={`donut__item${picked === slice.key ? ' is-picked' : ''}`} onClick={() => onPick(slice.key)} aria-pressed={picked === slice.key} data-testid="donut-item">
              <span className="chart__swatch" style={{ background: `var(${slice.colorVar})` }} aria-hidden="true" />
              <span className="donut__text">
                <span className="donut__label">{slice.label}</span>
                <span className="donut__share">{formatPercent(slice.shareBasisPoints)}</span>
              </span>
              <span className="donut__value">{scale.full(slice.totalMinor)}</span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
