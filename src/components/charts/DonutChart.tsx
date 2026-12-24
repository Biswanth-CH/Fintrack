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
const OUTER = SIZE / 2 - 1;
const INNER = OUTER - STROKE;
/** Between two slices, in px. */
const GAP = 3;

const at = (radius: number, angle: number) => `${(SIZE / 2 + radius * Math.sin(angle)).toFixed(2)} ${(SIZE / 2 - radius * Math.cos(angle)).toFixed(2)}`;

/** One piece of the ring as a closed shape, from one share of the circle to another. The gap is equally wide at both edges. */
function piece(from: number, to: number): string {
  if (to - from > 0.9999) return [OUTER, INNER].map((r) => `M${at(r, 0)}A${r} ${r} 0 1 1 ${at(r, Math.PI)}A${r} ${r} 0 1 1 ${at(r, 0)}Z`).join('');
  const [a, b] = [from * 2 * Math.PI, to * 2 * Math.PI];
  // A slice too small for its gaps still shows as a sliver.
  const inset = (r: number) => Math.min(GAP / 2 / r, Math.max(0, (b - a) / 2 - 0.004));
  const large = b - a - 2 * inset(OUTER) > Math.PI ? 1 : 0;
  return `M${at(OUTER, a + inset(OUTER))}A${OUTER} ${OUTER} 0 ${large} 1 ${at(OUTER, b - inset(OUTER))}L${at(INNER, b - inset(INNER))}A${INNER} ${INNER} 0 ${large} 0 ${at(INNER, a + inset(INNER))}Z`;
}

/** Shares of a whole, with every slice named and valued underneath, so colour is never the only key. A slice, or its name, can be picked. */
export function DonutChart({ slices, scale, label, picked, onPick, percent }: { slices: DonutSlice[]; /** The larger figure of each: its percentage, or its amount. */ percent: boolean; scale: Scale; label: string; picked: string | null; onPick: (key: string) => void }) {
  const whole = slices.reduce((sum, slice) => sum + slice.totalMinor, 0);
  let start = 0;
  const arcs = slices.map((slice) => {
    const share = whole > 0 ? slice.totalMinor / whole : 0;
    const arc = { slice, path: piece(start, start + share) };
    start += share;
    return arc;
  });
  return (
    <div className={`donut${picked === null ? '' : ' has-pick'}`}>
      <span className="donut__chart" role="img" aria-label={`${label}: ${slices.map((s) => `${s.label} ${formatPercent(s.shareBasisPoints)}`).join(', ')}`}>
        <svg width={SIZE} height={SIZE} viewBox={`0 0 ${SIZE} ${SIZE}`} aria-hidden="true">
          {arcs.map(({ slice, path }) => (
            <path key={slice.key} className={`donut__slice${picked === slice.key ? ' is-picked' : ''}`} style={{ color: `var(${slice.colorVar})` }} onClick={() => onPick(slice.key)} data-testid="donut-slice" d={path} fillRule="evenodd" />
          ))}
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
                <span className="donut__share">{percent ? scale.full(slice.totalMinor) : formatPercent(slice.shareBasisPoints)}</span>
              </span>
              <span className="donut__value">{percent ? formatPercent(slice.shareBasisPoints) : scale.full(slice.totalMinor)}</span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
