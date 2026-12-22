import { useState, type KeyboardEvent, type PointerEvent } from 'react';
import { formatMoney } from '../../utils/money';
import { compactMoney, type ChartPoint, type ChartSeries } from './BarChart';
import { ChartFrame } from './ChartFrame';
import { niceMax, tooltipStyle } from './chartScale';

/** One series over time. Slide a finger or the pointer along it to read each day. */
export function LineChart({ title, series, points, currency, height = 170, emptyText = 'No data for this period yet.' }: { title: string; series: ChartSeries; points: ChartPoint[]; currency: string; height?: number; emptyText?: string }) {
  const [active, setActive] = useState<number | null>(null);
  const values = points.map((p) => Math.max(0, p.values[series.key] ?? 0));
  const top = niceMax(Math.max(0, ...values));
  const x = (index: number) => (points.length === 1 ? 50 : (index / (points.length - 1)) * 100);
  const y = (value: number) => 100 - (value / top) * 100;
  const line = values.map((value, index) => `${index === 0 ? 'M' : 'L'}${x(index).toFixed(2)},${y(value).toFixed(2)}`).join(' ');
  const shown = active ?? points.length - 1;
  const point = points[shown];

  const read = (event: PointerEvent<HTMLDivElement>) => {
    const box = event.currentTarget.getBoundingClientRect();
    const ratio = Math.min(1, Math.max(0, (event.clientX - box.left) / box.width));
    setActive(Math.round(ratio * (points.length - 1)));
  };
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
    event.preventDefault();
    setActive(Math.min(points.length - 1, Math.max(0, shown + (event.key === 'ArrowRight' ? 1 : -1))));
  };

  return (
    <ChartFrame
      title={title}
      hasData={values.some((value) => value > 0)}
      emptyText={emptyText}
      columns={['Period', series.label]}
      rows={points.filter((_, index) => (values[index] ?? 0) > 0).map((p) => ({ key: p.key, cells: [p.longLabel, formatMoney(p.values[series.key] ?? 0, currency)] }))}
    >
      <div className="chart__body">
        <div className="chart__axis" style={{ height }} aria-hidden="true">
          <span style={{ top: 0 }}>{compactMoney(top, currency)}</span>
          <span style={{ top: '50%' }}>{compactMoney(top / 2, currency)}</span>
          <span style={{ top: '100%' }}>0</span>
        </div>
        <div
          className="chart__plot chart__plot--line"
          style={{ height }}
          role="slider"
          tabIndex={0}
          aria-label={title}
          aria-valuemin={0}
          aria-valuemax={points.length - 1}
          aria-valuenow={shown}
          aria-valuetext={point ? `${point.longLabel}: ${formatMoney(point.values[series.key] ?? 0, currency)}` : undefined}
          onPointerDown={read}
          onPointerMove={read}
          onPointerLeave={() => setActive(null)}
          onKeyDown={onKeyDown}
          onBlur={() => setActive(null)}
          data-testid="line-chart"
        >
          <span className="chart__grid" style={{ top: 0 }} aria-hidden="true" />
          <span className="chart__grid" style={{ top: '50%' }} aria-hidden="true" />
          <span className="chart__grid chart__grid--zero" style={{ top: '100%' }} aria-hidden="true" />
          <svg className="line-chart" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
            <path d={`${line} L${x(points.length - 1)},100 L${x(0)},100 Z`} fill={`var(${series.colorVar})`} opacity="0.1" />
            <path className="line-chart__line" d={line} pathLength={1} fill="none" stroke={`var(${series.colorVar})`} strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
          </svg>
          {point && (
            <>
              {active !== null && <span className="line-chart__cursor" style={{ left: `${x(shown)}%` }} aria-hidden="true" />}
              <span className="line-chart__dot" style={{ left: `${x(shown)}%`, top: `${y(values[shown] ?? 0)}%`, background: `var(${series.colorVar})` }} aria-hidden="true" />
              {active !== null && (
                <div className="chart__tooltip" style={tooltipStyle(x(shown))}>
                  <strong>{point.longLabel}</strong>
                  <span className="chart__tooltip-value">{formatMoney(point.values[series.key] ?? 0, currency)}</span>
                </div>
              )}
            </>
          )}
        </div>
        <div className="chart__labels chart__labels--line" aria-hidden="true">
          {points.map((p, index) => p.label && <span key={p.key} style={{ left: `${x(index)}%` }}>{p.label}</span>)}
        </div>
      </div>
    </ChartFrame>
  );
}
