import { useContext, useMemo, useState } from 'react';
import { topSlices, type BreakdownItem } from '../../domain/analytics';
import { canOpen } from '../../domain/customChart';
import { formatPercent } from '../../domain/plans';
import type { ChartKind } from '../../domain/uiPreferences';
import { useFinance } from '../../store/financeStore';
import { byAge, greenSlices, SLICE_COLORS, sliceColors } from '../../utils/sliceColors';
import { CategoryBadge } from '../finance/icons';
import { SwipeHint } from '../SwipeHint';
import { amountLength } from './BarChart';
import { DonutChart } from './DonutChart';
import { FigureMode } from './FigureSwitch';
import { LineArea } from './LineArea';
import type { Scale } from './scale';

const PLOT = 170;
/** Above the highest point of the line, for its dot. */
const HEADROOM = 8;
/** Types of transaction keep the colours they have everywhere. */
const OWN_COLOR: Record<string, string> = { expense: '--series-2', income: '--series-1' };

interface CategoryPlotProps {
  kind: ChartKind;
  title: string;
  items: BreakdownItem[];
  scale: Scale;
  /** One colour for all bars and the line: green for income, red for expense. */
  tone: 'income' | 'expense' | 'plain';
  /** What the share of the bar touched is a share of, e.g. "this spending". */
  whole: string;
  /** With icons under the bars. */
  icons?: boolean;
  /** A bar, point or slice touched opens what is inside it. Without this it only shows its share. */
  onOpen?: (item: BreakdownItem) => void;
}

/**
 * Totals by category or the like, largest first. The amount, or the percentage, runs up a bar when it fits and stands on top
 * of it when it doesn't. Many scroll sideways instead of shrinking. A pie gives each its own colour, and
 * income shades of green.
 */
export function CategoryPlot({ kind, title, items, scale, tone, whole, icons = false, onOpen }: CategoryPlotProps) {
  const [picked, setPicked] = useState<string | null>(null);
  const { percent } = useContext(FigureMode);
  const categories = useFinance((s) => s.categories);
  const order = useMemo(() => byAge(categories), [categories]);
  const slices = topSlices(items, SLICE_COLORS - 1);
  const colors = tone === 'income' ? greenSlices(slices.map((slice) => slice.key)) : sliceColors(slices.map((slice) => slice.key), order);
  const series = { income: 1, expense: 2, plain: 3 }[tone];
  const largest = items[0]?.totalMinor ?? 0;
  const chosen = (kind === 'pie' ? slices : items).find((item) => item.key === picked);
  const pick = (key: string) => {
    const item = items.find((each) => each.key === key);
    if (onOpen && item && canOpen(key)) onOpen(item);
    else setPicked((current) => (current === key ? null : key));
  };
  const many = kind !== 'pie' && items.length > 5;
  const hint = [onOpen && `Tap a ${{ bar: 'bar', line: 'point', pie: 'slice' }[kind]} for details`, many && (onOpen ? 'swipe for more' : 'Swipe for more')].filter(Boolean).join(', ');
  const below = (
    <>
      <p className="chart__readout" role="status">
        {chosen && `${chosen.label}: ${kind === 'line' ? `${scale.full(chosen.totalMinor)}, ` : ''}${formatPercent(chosen.shareBasisPoints)} of ${whole}`}
      </p>
      {hint && <SwipeHint>{hint}</SwipeHint>}
    </>
  );
  if (kind === 'pie')
    return (
      <>
        <DonutChart percent={percent} label={title} scale={scale} slices={slices.map((item, index) => ({ ...item, colorVar: OWN_COLOR[item.key] ?? colors[index] ?? '--series-other' }))} picked={chosen?.key ?? null} onPick={pick} />
        {below}
      </>
    );
  const line = kind === 'line';
  const y = (item: BreakdownItem) => PLOT - (item.totalMinor / (largest || 1)) * (PLOT - HEADROOM);
  return (
    <>
      <div className={`category-bars${line ? ' category-bars--line' : ''}${chosen ? ' has-pick' : ''}`} data-gesture="" role="list" aria-label={title} data-testid={line ? 'category-line' : 'category-bars'}>
        <div className="category-bars__run">
          {line && <LineArea lines={[{ key: 'total', colorVar: `--series-${series}`, ys: items.map(y) }]} height={PLOT} zero={PLOT} picked={chosen ? items.indexOf(chosen) : null} />}
          {items.map((item, index) => {
            const amount = scale.full(item.totalMinor);
            const height = Math.max(4, (item.totalMinor / largest) * PLOT);
            const text = percent ? formatPercent(item.shareBasisPoints) : amount;
            const inside = height >= amountLength(text, 7);
            return (
              <div key={item.key} role="listitem" className="category-bars__slot">
                <button type="button" className={`category-bars__column${picked === item.key ? ' is-picked' : ''}`} onClick={() => pick(item.key)} aria-pressed={onOpen ? undefined : picked === item.key} aria-label={`${item.label}: ${amount}, ${formatPercent(item.shareBasisPoints)}`} data-testid="category-bar">
                  <span className="category-bars__plot" style={{ height: PLOT }}>
                    {!line && (
                      <>
                        {!inside && <span className="category-bars__amount">{text}</span>}
                        <span className="category-bars__bar" style={{ height, ['--bar' as string]: `var(--series-${series})`, animationDelay: `${Math.min(index * 30, 240)}ms` }}>
                          {inside && <span className="category-bars__amount">{text}</span>}
                        </span>
                      </>
                    )}
                  </span>
                  <span className="category-bars__label">
                    {icons && <CategoryBadge icon={item.icon} size={17} />}
                    <span>{item.label}</span>
                    {line && <strong className="category-bars__value">{percent ? text : scale.compact(item.totalMinor)}</strong>}
                  </span>
                </button>
              </div>
            );
          })}
        </div>
      </div>
      {below}
    </>
  );
}
