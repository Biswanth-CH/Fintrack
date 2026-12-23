import { useMemo, useState } from 'react';
import { ChartColumn, ChartPie } from 'lucide-react';
import { topSlices, type BreakdownItem } from '../../domain/analytics';
import { formatPercent } from '../../domain/plans';
import { toggleId } from '../../domain/uiPreferences';
import { updateUiPreferences, useUiPreferences } from '../../store/uiPreferencesStore';
import { useFinance } from '../../store/financeStore';
import { formatMoney } from '../../utils/money';
import { byAge, greenSlices, SLICE_COLORS, sliceColors, sliceInk } from '../../utils/sliceColors';
import { CategoryBadge } from '../finance/icons';
import { Segmented } from '../motion/PillBar';
import { amountLength } from './BarChart';
import { SwipeHint } from '../SwipeHint';
import { ChartFrame } from './ChartFrame';
import { DonutChart } from './DonutChart';

const PLOT = 170;
const CHART_KINDS = [
  { value: 'bar', label: <><ChartColumn size={17} aria-hidden="true" /> <span className="visually-hidden">Bars</span></> },
  { value: 'pie', label: <><ChartPie size={17} aria-hidden="true" /> <span className="visually-hidden">Pie</span></> },
] as const;

/**
 * Totals by category, largest first. Bars are the default: the amount runs up the bar when it fits
 * and stands on top of it when it doesn't. Many categories scroll sideways instead of shrinking.
 * Income is always green: one green for every bar, shades of it for the slices of a pie.
 */
export function CategoryChart({ id, title, items, currency, emptyText, noun, green = false }: { /** Its card, which remembers bars or pie. */ id: string; green?: boolean; title: string; items: BreakdownItem[]; currency: string; emptyText: string; /** "spending" or "income", for the share of the bar touched. */ noun: string }) {
  const kind = useUiPreferences((p) => p.pieCharts.includes(id)) ? 'pie' : 'bar';
  const [picked, setPicked] = useState<string | null>(null);
  const categories = useFinance((s) => s.categories);
  const order = useMemo(() => byAge(categories), [categories]);
  const slices = topSlices(items, SLICE_COLORS - 1);
  const colors = green ? greenSlices(slices.map((slice) => slice.key)) : sliceColors(slices.map((slice) => slice.key), order);
  const largest = items[0]?.totalMinor ?? 0;
  const chosen = items.find((item) => item.key === picked);
  return (
    <ChartFrame
      title={title}
      hasData={items.length > 0}
      emptyText={emptyText}
      columns={['Category', 'Amount', 'Share']}
      rows={items.map((item) => ({ key: item.key, cells: [item.label, formatMoney(item.totalMinor, currency), formatPercent(item.shareBasisPoints)] }))}
      corner={
        <Segmented
          className="segmented--compact chart-switch"
          label="Chart type"
          testPrefix="chart-"
          value={kind}
          onChange={(next) => updateUiPreferences((p) => ({ pieCharts: toggleId(p.pieCharts, id, next === 'pie') }))}
          options={CHART_KINDS}
        />
      }
    >
      {kind === 'pie' ? (
        <DonutChart label={title} currency={currency} slices={slices.map((item, index) => ({ ...item, colorVar: colors[index] ?? '--series-other' }))} />
      ) : (
        <>
          <div className={`category-bars${chosen ? ' has-pick' : ''}`} data-gesture="" role="list" aria-label={title} data-testid="category-bars">
            {items.map((item, index) => {
              const amount = formatMoney(item.totalMinor, currency);
              const height = Math.max(4, (item.totalMinor / largest) * PLOT);
              // Bars and pie share their colours; what the pie calls Other is grey in both.
              const color = green ? '--series-1' : colors[slices.findIndex((slice) => slice.key === item.key)] ?? '--series-other';
              const inside = height >= amountLength(amount, 7);
              return (
                <div key={item.key} role="listitem" className="category-bars__slot">
                  <button type="button" className={`category-bars__column${picked === item.key ? ' is-picked' : ''}`} onClick={() => setPicked((current) => (current === item.key ? null : item.key))} aria-pressed={picked === item.key} aria-label={`${item.label}: ${amount}, ${formatPercent(item.shareBasisPoints)}`} data-testid="category-bar">
                    <span className="category-bars__plot" style={{ height: PLOT }}>
                      {!inside && <span className="category-bars__amount">{amount}</span>}
                      <span className="category-bars__bar" style={{ height, ['--bar' as string]: `var(${color})`, ['--bar-ink' as string]: `var(${sliceInk(color)})`, animationDelay: `${Math.min(index * 30, 240)}ms` }}>
                        {inside && <span className="category-bars__amount">{amount}</span>}
                      </span>
                    </span>
                    <span className="category-bars__label">
                      <CategoryBadge icon={item.icon} size={17} />
                      <span>{item.label}</span>
                    </span>
                  </button>
                </div>
              );
            })}
          </div>
          {items.length > 5 && <SwipeHint>Swipe the bars for more categories</SwipeHint>}
          <p className="chart__readout" role="status">
            {chosen && `${chosen.label} is ${formatPercent(chosen.shareBasisPoints)} of this ${noun}.`}
          </p>
        </>
      )}
    </ChartFrame>
  );
}
