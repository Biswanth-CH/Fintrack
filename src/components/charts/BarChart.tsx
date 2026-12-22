import { useState } from 'react';
import type { MinorUnits } from '../../types/money';
import { formatMoney } from '../../utils/money';
import { ChartFrame, ChartLegend } from './ChartFrame';
import { niceMax, tooltipStyle } from './chartScale';

export interface ChartSeries {
  key: string;
  label: string;
  /** CSS colour variable for the marks (text always uses text tokens). */
  colorVar: string;
}

export interface ChartPoint {
  key: string;
  /** Short axis label; empty to skip a label on dense charts. */
  label: string;
  /** Full label for the tooltip and the table. */
  longLabel: string;
  values: Record<string, MinorUnits>;
}

interface BarChartProps {
  title: string;
  series: ChartSeries[];
  points: ChartPoint[];
  currency: string;
  height?: number;
  /** Shown instead of the chart when every value is zero. */
  emptyText?: string;
}

/** Compact axis amount, e.g. ₹12.5K / ₹1.2L-free style: 12.5K, 3.4M. */
export function compactMoney(amountMinor: MinorUnits, currency: string): string {
  const exponent = currency === 'JPY' ? 0 : currency === 'KWD' ? 3 : 2;
  const major = amountMinor / 10 ** exponent;
  const formatted = new Intl.NumberFormat('en-IN', { notation: 'compact', maximumFractionDigits: 1 }).format(major);
  return `${currency === 'INR' ? '₹' : ''}${formatted}${currency === 'INR' ? '' : ` ${currency}`}`;
}

/**
 * Grouped vertical bars on one shared axis. Negative values (savings) hang below a zero line.
 * Hover / focus a column for its tooltip; a table view lists every value for screen readers and
 * anyone who prefers numbers. Colour never carries identity alone: a legend names each series.
 */
export function BarChart({ title, series, points, currency, height = 180, emptyText = 'No data for this period yet.' }: BarChartProps) {
  const [active, setActive] = useState<string | null>(null);
  const all = points.flatMap((p) => series.map((s) => p.values[s.key] ?? 0));
  const top = niceMax(Math.max(0, ...all));
  const bottom = Math.min(0, ...all) < 0 ? niceMax(-Math.min(0, ...all)) : 0;
  const span = top + bottom;
  const zeroPct = (top / span) * 100;
  const activePoint = points.find((p) => p.key === active) ?? null;
  const activeIndex = activePoint ? points.indexOf(activePoint) : -1;

  return (
    <ChartFrame
      title={title}
      hasData={all.some((v) => v !== 0)}
      emptyText={emptyText}
      aside={series.length > 1 && <ChartLegend items={series} />}
      columns={['Period', ...series.map((s) => s.label)]}
      rows={points.filter((p) => series.some((s) => (p.values[s.key] ?? 0) !== 0)).map((p) => ({ key: p.key, cells: [p.longLabel, ...series.map((s) => formatMoney(p.values[s.key] ?? 0, currency))] }))}
    >
      <div className="chart__body" onMouseLeave={() => setActive(null)}>
        <div className="chart__axis" style={{ height }} aria-hidden="true">
          <span style={{ top: 0 }}>{compactMoney(top, currency)}</span>
          <span style={{ top: `${zeroPct}%` }}>0</span>
          {bottom > 0 && <span style={{ top: '100%' }}>−{compactMoney(bottom, currency)}</span>}
        </div>
        <div className="chart__plot" style={{ height }}>
          <span className="chart__grid" style={{ top: 0 }} aria-hidden="true" />
          <span className="chart__grid chart__grid--zero" style={{ top: `${zeroPct}%` }} aria-hidden="true" />
          {bottom > 0 && <span className="chart__grid" style={{ top: '100%' }} aria-hidden="true" />}
          <div className="chart__columns">
            {points.map((p) => (
              <div
                key={p.key}
                className={`chart__column${active === p.key ? ' is-active' : ''}`}
                tabIndex={0}
                role="img"
                aria-label={`${p.longLabel}: ${series.map((s) => `${s.label} ${formatMoney(p.values[s.key] ?? 0, currency)}`).join(', ')}`}
                onMouseEnter={() => setActive(p.key)}
                onFocus={() => setActive(p.key)}
                onBlur={() => setActive(null)}
              >
                {series.map((s) => {
                  const v = p.values[s.key] ?? 0;
                  const pct = (Math.abs(v) / span) * 100;
                  return (
                    <span
                      key={s.key}
                      className={`chart__bar${v < 0 ? ' chart__bar--down' : ''}`}
                      style={v < 0 ? { top: `${zeroPct}%`, height: `${pct}%`, background: `var(${s.colorVar})` } : { bottom: `${100 - zeroPct}%`, height: `${pct}%`, background: `var(${s.colorVar})` }}
                    />
                  );
                })}
              </div>
            ))}
          </div>
          {activePoint && (
            <div className="chart__tooltip" role="status" style={tooltipStyle(((activeIndex + 0.5) / points.length) * 100)}>
              <strong>{activePoint.longLabel}</strong>
              {series.map((s) => (
                <span key={s.key} className="chart__tooltip-row">
                  <span className="chart__swatch" style={{ background: `var(${s.colorVar})` }} aria-hidden="true" />
                  {s.label}
                  <span className="chart__tooltip-value">{formatMoney(activePoint.values[s.key] ?? 0, currency)}</span>
                </span>
              ))}
            </div>
          )}
        </div>
        <div className="chart__labels" aria-hidden="true">
          {points.map((p) => (
            <span key={p.key}>{p.label}</span>
          ))}
        </div>
      </div>
    </ChartFrame>
  );
}
