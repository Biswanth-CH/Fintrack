import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react';
import { ChevronsLeftRight, MoveHorizontal } from 'lucide-react';
import { chartKind } from '../../domain/uiPreferences';
import { useUiPreferences } from '../../store/uiPreferencesStore';
import type { MinorUnits } from '../../types/money';
import { haptic } from '../../utils/haptics';
import { SwipeHint } from '../SwipeHint';
import { ChartFrame } from './ChartFrame';
import { ChartKindSwitch } from './ChartKindSwitch';
import { LineArea } from './LineArea';
import type { Scale } from './scale';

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
  /** Its card, which remembers bars or a line. */
  id?: string;
  /** Always this one, without a switch. */
  kind?: 'bar' | 'line';
  title: string;
  series: ChartSeries[];
  points: ChartPoint[];
  scale: Scale;
  /** What the figure above the bars covers while none is picked, e.g. "Last 12 months". */
  periodLabel: string;
  height?: number;
  /** Shown instead of the chart when every value is zero. */
  emptyText?: string;
  /** Between the title and the chart: a period switch. */
  aside?: ReactNode;
}

/** Half the pill, and the room it keeps from the ends of its track (.bars__pill). */
const PILL_REACH = 28;

/** Bars wide enough to carry their own amount. */
const MOST_LABELLED = 14;

/** Room a vertical amount needs on a bar, in px. */
export function amountLength(text: string, perCharacter: number): number {
  return text.length * perCharacter + 14;
}

/**
 * Bars that carry their own amounts, with the exact figures above: the whole period, or the bar
 * touched. Tap or slide along the bars, or slide the pill under them, which is easier when they are thin;
 * arrow keys work too. Amounts below zero hang under the line. The same as a soft line, for those who prefer it.
 */
export function BarChart({ id = '', kind, title, series, points, scale, periodLabel, height = 168, emptyText = 'Nothing in this period yet', aside }: BarChartProps) {
  const saved = useUiPreferences((p) => chartKind(p, id));
  const line = (kind ?? saved) === 'line';
  const [picked, setPicked] = useState<number | null>(null);
  /** Chosen with the pill: a mouse leaving the chart doesn't undo it. */
  const pinned = useRef(false);
  const value = (point: ChartPoint, key: string) => point.values[key] ?? 0;
  const all = points.flatMap((p) => series.map((s) => value(p, s.key)));
  // Too long a list of values for the arguments of one call to Math.max.
  const top = all.reduce((most, v) => Math.max(most, v), 0);
  const bottom = all.reduce((most, v) => Math.max(most, -v), 0);
  // A line keeps clear of the edges, or half its width would be cut off.
  const room = line ? 4 : 0;
  const px = (height - room * 2) / (top + bottom || 1);
  const zero = line && bottom === 0 ? height : room + top * px;
  const y = (v: number) => (line && bottom === 0 ? room + (top - v) * ((height - room) / (top || 1)) : zero - v * px);
  const labelled = points.length * series.length <= MOST_LABELLED;
  const point = picked === null ? undefined : points[picked];
  const figure = (key: string) => (point ? value(point, key) : points.reduce((sum, p) => sum + value(p, key), 0));

  // Kept while another bar is picked, so a slide only changes classes.
  const columns = useMemo(
    () =>
      points.map((p, index) =>
        series.map((s) => {
          const v = p.values[s.key] ?? 0;
          const size = v === 0 ? 0 : Math.max(3, Math.abs(v) * px);
          const text = labelled ? scale.compact(Math.abs(v)) : '';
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
                <span className="bars__amount bars__amount--outside" style={{ [down ? 'top' : 'bottom']: (down ? zero : height - zero) + size + 4 }}>
                  {text}
                </span>
              )}
            </span>
          );
        }),
      ),
    // The list of series is made anew on each render: its keys say the same.
    [points, series.map((s) => s.key).join(), px, zero, height, labelled, scale],
  );

  const read = (event: PointerEvent<HTMLDivElement>) => {
    const box = event.currentTarget.getBoundingClientRect();
    return Math.min(points.length - 1, Math.max(0, Math.floor(((event.clientX - box.left) / box.width) * points.length)));
  };
  // The pill itself follows the finger outside React, once per frame; the bars change only when another is reached.
  const pill = useRef<HTMLSpanElement>(null);
  const frame = useRef(0);
  const follow = (event: PointerEvent<HTMLDivElement>) => {
    const box = event.currentTarget.getBoundingClientRect();
    const x = Math.min(box.width - PILL_REACH, Math.max(PILL_REACH, event.clientX - box.left));
    window.cancelAnimationFrame(frame.current);
    frame.current = window.requestAnimationFrame(() => {
      pill.current?.classList.add('is-dragging');
      pill.current?.style.setProperty('--drag', `${x.toFixed(1)}px`);
    });
  };
  /** Glides from where the finger left it onto its bar. */
  const release = () => {
    window.cancelAnimationFrame(frame.current);
    pill.current?.classList.remove('is-dragging');
    pill.current?.style.removeProperty('--drag');
  };
  useEffect(() => () => window.cancelAnimationFrame(frame.current), []);
  const slide = (event: PointerEvent<HTMLDivElement>) => {
    // The bars behind have their own tap and slide.
    event.stopPropagation();
    if (event.type === 'pointermove' && !event.currentTarget.hasPointerCapture(event.pointerId)) return;
    follow(event);
    const next = read(event);
    pinned.current = true;
    if (next === picked) return;
    haptic('tap');
    setPicked(next);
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
      asideAlways
      corner={!kind && id && <ChartKindSwitch id={id} value={line ? 'line' : 'bar'} kinds={['bar', 'line']} />}
      columns={['Period', ...series.map((s) => s.label)]}
      rows={points.filter((p) => series.some((s) => value(p, s.key) !== 0)).map((p) => ({ key: p.key, cells: [p.longLabel, ...series.map((s) => scale.full(value(p, s.key)))] }))}
    >
      <div className="readout" data-testid="chart-readout">
        <span className="readout__when">{point ? point.longLabel : periodLabel}</span>
        {series.map((s) => (
          <span key={s.key} className="readout__item">
            <span className="readout__label">
              <span className="chart__swatch" style={{ background: `var(${s.colorVar})` }} aria-hidden="true" />
              {s.label}
            </span>
            <span className="readout__value">{scale.full(figure(s.key))}</span>
          </span>
        ))}
      </div>
      <div
        className={`bars${line ? ' bars--line' : ''}${point ? ' has-pick' : ''}${points.length > 20 ? ' bars--dense' : ''}`}
        style={{ ['--bars-gap' as string]: line ? '0px' : points.length > 20 ? '2px' : series.length > 1 ? '8px' : '4px' }}
        role="slider"
        tabIndex={0}
        aria-label={title}
        aria-valuemin={0}
        aria-valuemax={points.length - 1}
        aria-valuenow={picked ?? points.length - 1}
        aria-valuetext={point ? `${point.longLabel}: ${series.map((s) => `${s.label} ${scale.full(value(point, s.key))}`).join(', ')}` : `${periodLabel}: ${series.map((s) => `${s.label} ${scale.full(figure(s.key))}`).join(', ')}`}
        data-gesture=""
        onPointerDown={(event) => {
          const next = read(event);
          setPicked((current) => (current === next ? null : next));
        }}
        onPointerMove={(event) => {
          if (event.pointerType !== 'mouse' && event.buttons === 0) return;
          pinned.current = false;
          setPicked(read(event));
        }}
        onPointerLeave={(event) => event.pointerType === 'mouse' && !pinned.current && setPicked(null)}
        onKeyDown={onKeyDown}
        onBlur={() => setPicked(null)}
        data-testid={line ? 'line-chart' : 'bar-chart'}
      >
        <div className="bars__plot" style={{ height }}>
          <span className="bars__line" style={{ top: zero }} aria-hidden="true" />
          {line && <LineArea lines={series.map((s) => ({ key: s.key, colorVar: s.colorVar, ys: points.map((p) => y(value(p, s.key))) }))} height={height} zero={zero} picked={picked} />}
          {points.map((p, index) => (
            <span key={p.key} className={`bars__slot${picked === index ? ' is-picked' : ''}`} aria-hidden="true">
              {!line && columns[index]}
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
        {points.length > 2 && (
          <div
            className="bars__track"
            onPointerDown={(event) => {
              event.currentTarget.setPointerCapture(event.pointerId);
              slide(event);
            }}
            onPointerMove={slide}
            onLostPointerCapture={release}
            aria-hidden="true"
            data-testid="chart-slider"
          >
            <span ref={pill} className="bars__pill" data-set={point ? '' : undefined} style={{ ['--at' as string]: `${(((picked ?? points.length - 1) + 0.5) / points.length) * 100}%` }}>
              <ChevronsLeftRight size={16} />
            </span>
          </div>
        )}
      </div>
      {points.length > 2 && <SwipeHint><span className="chart-hint"><MoveHorizontal size={15} aria-hidden="true" /> Slide to pick a {line ? 'point' : 'bar'}</span></SwipeHint>}
    </ChartFrame>
  );
}
