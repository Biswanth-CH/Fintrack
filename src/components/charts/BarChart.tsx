import { useState, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react';
import type { MinorUnits } from '../../types/money';
import { formatMoney } from '../../utils/money';
import { ChartFrame } from './ChartFrame';

export interface ChartSeries {
  key: string;
  label: string;
  /** CSS colour variable for the marks (text always uses text tokens). */
  colorVar: string;
  /** Colour of an amount written on the bar. */
  inkVar: string;
}

export interface ChartPoint {
  key: string;
  /** Short axis label; empty to skip a label on dense charts. */
  label: string;
  /** Full label for the figure above the chart and the table. */
  longLabel: string;
  values: Record<string, MinorUnits>;
}

interface BarChartProps {
  title: string;
  series: ChartSeries[];
  points: ChartPoint[];
  currency: string;
  /** What the figure above the bars covers while none is picked, e.g. "Last 12 months". */
  periodLabel: string;
  height?: number;
  /** Shown instead of the chart when every value is zero. */
  emptyText?: string;
  /** Between the title and the chart: a period switch. */
  aside?: ReactNode;
}

/** Compact amount, e.g. ₹12.5K, ₹3.4M. */
export function compactMoney(amountMinor: MinorUnits, currency: string): string {
  const exponent = currency === 'JPY' ? 0 : currency === 'KWD' ? 3 : 2;
  const major = amountMinor / 10 ** exponent;
  const formatted = new Intl.NumberFormat('en-IN', { notation: 'compact', maximumFractionDigits: 1 }).format(major);
  return `${currency === 'INR' ? '₹' : ''}${formatted}${currency === 'INR' ? '' : ` ${currency}`}`;
}

/** Bars wide enough to carry their own amount. */
const MOST_LABELLED = 14;

/** Room a vertical amount needs on a bar, in px. */
export function amountLength(text: string, perCharacter: number): number {
  return text.length * perCharacter + 14;
}

/**
 * Bars that carry their own amounts, with the exact figures above: the whole period, or the bar
 * touched. Tap or slide along the bars; arrow keys work too. Amounts below zero hang under the line.
 */
export function BarChart({ title, series, points, currency, periodLabel, height = 170, emptyText = 'No data for this period yet.', aside }: BarChartProps) {
  const [picked, setPicked] = useState<number | null>(null);
  const value = (point: ChartPoint, key: string) => point.values[key] ?? 0;
  const all = points.flatMap((p) => series.map((s) => value(p, s.key)));
  const top = Math.max(0, ...all);
  const bottom = Math.max(0, ...all.map((v) => -v));
  const px = height / (top + bottom || 1);
  const zero = top * px;
  const labelled = points.length * series.length <= MOST_LABELLED;
  const point = picked === null ? undefined : points[picked];
  const figure = (key: string) => (point ? value(point, key) : points.reduce((sum, p) => sum + value(p, key), 0));

  const read = (event: PointerEvent<HTMLDivElement>) => {
    const box = event.currentTarget.getBoundingClientRect();
    return Math.min(points.length - 1, Math.max(0, Math.floor(((event.clientX - box.left) / box.width) * points.length)));
  };
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key === 'Escape') return setPicked(null);
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
    event.preventDefault();
    setPicked((current) => (current === null ? points.length - 1 : Math.min(points.length - 1, Math.max(0, current + (event.key === 'ArrowRight' ? 1 : -1)))));
  };

  return (
    <ChartFrame
      title={title}
      hasData={all.some((v) => v !== 0)}
      emptyText={emptyText}
      aside={aside}
      asideWhenEmpty
      columns={['Period', ...series.map((s) => s.label)]}
      rows={points.filter((p) => series.some((s) => value(p, s.key) !== 0)).map((p) => ({ key: p.key, cells: [p.longLabel, ...series.map((s) => formatMoney(value(p, s.key), currency))] }))}
    >
      <div className="readout" data-testid="chart-readout">
        <span className="readout__when">{point ? point.longLabel : periodLabel}</span>
        {series.map((s) => (
          <span key={s.key} className="readout__item">
            <span className="readout__label">
              <span className="chart__swatch" style={{ background: `var(${s.colorVar})` }} aria-hidden="true" />
              {s.label}
            </span>
            <span className="readout__value">{formatMoney(figure(s.key), currency)}</span>
          </span>
        ))}
      </div>
      <div
        className={`bars${point ? ' has-pick' : ''}${points.length > 20 ? ' bars--dense' : ''}`}
        style={{ ['--bars-gap' as string]: points.length > 20 ? '2px' : series.length > 1 ? '9px' : '6px' }}
        role="slider"
        tabIndex={0}
        aria-label={title}
        aria-valuemin={0}
        aria-valuemax={points.length - 1}
        aria-valuenow={picked ?? points.length - 1}
        aria-valuetext={point ? `${point.longLabel}: ${series.map((s) => `${s.label} ${formatMoney(value(point, s.key), currency)}`).join(', ')}` : `${periodLabel}: ${series.map((s) => `${s.label} ${formatMoney(figure(s.key), currency)}`).join(', ')}`}
        data-gesture=""
        onPointerDown={(event) => {
          const next = read(event);
          setPicked((current) => (current === next ? null : next));
        }}
        onPointerMove={(event) => (event.pointerType === 'mouse' || event.buttons > 0) && setPicked(read(event))}
        onPointerLeave={(event) => event.pointerType === 'mouse' && setPicked(null)}
        onKeyDown={onKeyDown}
        onBlur={() => setPicked(null)}
        data-testid="bar-chart"
      >
        <div className="bars__plot" style={{ height }}>
          <span className="bars__line" style={{ top: zero }} aria-hidden="true" />
          {points.map((p, index) => (
            <span key={p.key} className={`bars__slot${picked === index ? ' is-picked' : ''}`} aria-hidden="true">
              {series.map((s) => {
                const v = value(p, s.key);
                const size = v === 0 ? 0 : Math.max(3, Math.abs(v) * px);
                const text = compactMoney(Math.abs(v), currency);
                const inside = size >= amountLength(text, 6.2);
                const down = v < 0;
                return (
                  <span key={s.key} className="bars__column">
                    <span
                      className={`bars__bar${down ? ' bars__bar--down' : ''}`}
                      style={{ [down ? 'top' : 'bottom']: down ? zero : height - zero, height: size, ['--bar' as string]: `var(${s.colorVar})`, ['--bar-ink' as string]: `var(${s.inkVar})`, animationDelay: `${Math.min(index * 18, 240)}ms` }}
                    >
                      {labelled && inside && <span className="bars__amount">{text}</span>}
                    </span>
                    {labelled && !inside && size > 0 && (
                      <span className="bars__amount bars__amount--outside" style={{ [down ? 'top' : 'bottom']: (down ? zero : height - zero) + size + 5 }}>
                        {text}
                      </span>
                    )}
                  </span>
                );
              })}
            </span>
          ))}
        </div>
        <div className="bars__labels" aria-hidden="true">
          {points.map((p, index) => (
            <span key={p.key} className={picked === index ? 'is-picked' : undefined}>
              {p.label}
            </span>
          ))}
        </div>
      </div>
    </ChartFrame>
  );
}
