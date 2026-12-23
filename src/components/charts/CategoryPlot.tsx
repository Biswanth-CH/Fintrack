import { useMemo, useState } from 'react';
import { ChevronRight } from 'lucide-react';
import { topSlices, type BreakdownItem } from '../../domain/analytics';
import type { Measure } from '../../domain/customChart';
import type { SearchFilters } from '../../domain/customQuery';
import { formatPercent } from '../../domain/plans';
import { useSubcategories } from '../../hooks/useSubcategories';
import type { ChartKind } from '../../domain/uiPreferences';
import { useFinance } from '../../store/financeStore';
import { byAge, greenSlices, SLICE_COLORS, sliceColors } from '../../utils/sliceColors';
import { CategoryBadge } from '../finance/icons';
import { SwipeHint } from '../SwipeHint';
import { amountLength } from './BarChart';
import { DonutChart } from './DonutChart';
import { LineArea } from './LineArea';
import type { Scale } from './scale';
import { SubcategoryChart } from './SubcategoryChart';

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
  swipeHint?: string;
  /** Categories: what was counted, so the one touched can open into its subcategories. */
  details?: { filters: SearchFilters; measure: Exclude<Measure, 'both'> };
}

/**
 * Totals by category or the like, largest first. The amount runs up a bar when it fits and stands on top
 * of it when it doesn't. Many scroll sideways instead of shrinking. A pie gives each its own colour, and
 * income shades of green. A category touched that has subcategories offers a chart of them.
 */
export function CategoryPlot({ kind, title, items, scale, tone, whole, icons = false, swipeHint = 'Swipe the bars for more categories', details }: CategoryPlotProps) {
  const [picked, setPicked] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const categories = useFinance((s) => s.categories);
  const order = useMemo(() => byAge(categories), [categories]);
  const slices = topSlices(items, SLICE_COLORS - 1);
  const colors = tone === 'income' ? greenSlices(slices.map((slice) => slice.key)) : sliceColors(slices.map((slice) => slice.key), order);
  const series = { income: 1, expense: 2, plain: 3 }[tone];
  const largest = items[0]?.totalMinor ?? 0;
  const chosen = (kind === 'pie' ? slices : items).find((item) => item.key === picked);
  const opens = useSubcategories(details && chosen ? chosen.key : null).length > 0;
  const pick = (key: string) => setPicked((current) => (current === key ? null : key));
  const readout = (
    <div className="chart__pick">
      <p className="chart__readout" role="status">
        {chosen && `${chosen.label}: ${kind === 'line' ? `${scale.full(chosen.totalMinor)}, ` : ''}${formatPercent(chosen.shareBasisPoints)} of ${whole}`}
      </p>
      {details && chosen && opens && (
        <>
          <button type="button" className="button button--ghost button--small" onClick={() => setOpen(true)} aria-label={`See the subcategories of ${chosen.label}`} data-testid="open-subcategories">
            Subcategories <ChevronRight size={16} aria-hidden="true" />
          </button>
          <SubcategoryChart isOpen={open} onClose={() => setOpen(false)} category={chosen} kind={kind} scale={scale} tone={tone} {...details} />
        </>
      )}
    </div>
  );
  if (kind === 'pie')
    return (
      <>
        <DonutChart label={title} scale={scale} slices={slices.map((item, index) => ({ ...item, colorVar: OWN_COLOR[item.key] ?? colors[index] ?? '--series-other' }))} picked={chosen?.key ?? null} onPick={pick} />
        {readout}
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
            const inside = height >= amountLength(amount, 7);
            return (
              <div key={item.key} role="listitem" className="category-bars__slot">
                <button type="button" className={`category-bars__column${picked === item.key ? ' is-picked' : ''}`} onClick={() => pick(item.key)} aria-pressed={picked === item.key} aria-label={`${item.label}: ${amount}, ${formatPercent(item.shareBasisPoints)}`} data-testid="category-bar">
                  <span className="category-bars__plot" style={{ height: PLOT }}>
                    {!line && (
                      <>
                        {!inside && <span className="category-bars__amount">{amount}</span>}
                        <span className="category-bars__bar" style={{ height, ['--bar' as string]: `var(--series-${series})`, ['--bar-ink' as string]: `var(--series-ink-${series})`, animationDelay: `${Math.min(index * 30, 240)}ms` }}>
                          {inside && <span className="category-bars__amount">{amount}</span>}
                        </span>
                      </>
                    )}
                  </span>
                  <span className="category-bars__label">
                    {icons && <CategoryBadge icon={item.icon} size={17} />}
                    <span>{item.label}</span>
                    {line && <strong className="category-bars__value">{scale.compact(item.totalMinor)}</strong>}
                  </span>
                </button>
              </div>
            );
          })}
        </div>
      </div>
      {items.length > 5 && <SwipeHint>{swipeHint}</SwipeHint>}
      {readout}
    </>
  );
}
