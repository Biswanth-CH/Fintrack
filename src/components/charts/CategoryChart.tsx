import { useState } from 'react';
import { ChartColumn, ChartPie } from 'lucide-react';
import { topSlices, type BreakdownItem } from '../../domain/analytics';
import { formatPercent } from '../../domain/plans';
import { updateUiPreferences, useUiPreferences } from '../../store/uiPreferencesStore';
import { formatMoney } from '../../utils/money';
import { CategoryBadge } from '../finance/icons';
import { Segmented } from '../motion/PillBar';
import { amountLength } from './BarChart';
import { ChartFrame } from './ChartFrame';
import { DonutChart } from './DonutChart';

const PLOT = 170;
const CHART_KINDS = [
  { value: 'bar', label: <><ChartColumn size={16} aria-hidden="true" /> Bars</> },
  { value: 'pie', label: <><ChartPie size={16} aria-hidden="true" /> Pie</> },
] as const;
const SLICE_COLORS = ['--series-1', '--series-2', '--series-3', '--series-4', '--series-5'];

/**
 * Totals by category, largest first. Bars are the default: the amount runs up the bar when it fits
 * and stands on top of it when it doesn't. Many categories scroll sideways instead of shrinking.
 */
export function CategoryChart({ title, items, currency, emptyText, colorVar, inkVar, noun }: { title: string; items: BreakdownItem[]; currency: string; emptyText: string; colorVar: string; inkVar: string; /** "spending" or "income", for the share of the bar touched. */ noun: string }) {
  const kind = useUiPreferences((p) => p.categoryChart);
  const [picked, setPicked] = useState<string | null>(null);
  const largest = items[0]?.totalMinor ?? 0;
  const chosen = items.find((item) => item.key === picked);
  return (
    <ChartFrame
      title={title}
      hasData={items.length > 0}
      emptyText={emptyText}
      columns={['Category', 'Amount', 'Share']}
      rows={items.map((item) => ({ key: item.key, cells: [item.label, formatMoney(item.totalMinor, currency), formatPercent(item.shareBasisPoints)] }))}
      aside={
        <Segmented
          className="segmented--compact chart-switch"
          label="Chart type"
          testPrefix="chart-"
          value={kind}
          onChange={(categoryChart) => updateUiPreferences(() => ({ categoryChart }))}
          options={CHART_KINDS}
        />
      }
    >
      {kind === 'pie' ? (
        <DonutChart label={title} currency={currency} slices={topSlices(items, SLICE_COLORS.length).map((item, index) => ({ ...item, colorVar: SLICE_COLORS[index] ?? '--series-other' }))} />
      ) : (
        <>
          <div className={`category-bars${chosen ? ' has-pick' : ''}`} style={{ ['--bar' as string]: `var(${colorVar})`, ['--bar-ink' as string]: `var(${inkVar})` }} data-gesture="" role="list" aria-label={title} data-testid="category-bars">
            {items.map((item, index) => {
              const amount = formatMoney(item.totalMinor, currency);
              const height = Math.max(4, (item.totalMinor / largest) * PLOT);
              const inside = height >= amountLength(amount, 7);
              return (
                <div key={item.key} role="listitem" className="category-bars__slot">
                  <button type="button" className={`category-bars__column${picked === item.key ? ' is-picked' : ''}`} onClick={() => setPicked((current) => (current === item.key ? null : item.key))} aria-pressed={picked === item.key} aria-label={`${item.label}: ${amount}, ${formatPercent(item.shareBasisPoints)}`} data-testid="category-bar">
                    <span className="category-bars__plot" style={{ height: PLOT }}>
                      {!inside && <span className="category-bars__amount">{amount}</span>}
                      <span className="category-bars__bar" style={{ height, animationDelay: `${Math.min(index * 30, 240)}ms` }}>
                        {inside && <span className="category-bars__amount">{amount}</span>}
                      </span>
                    </span>
                    <span className="category-bars__label">
                      <CategoryBadge icon={item.icon} size={14} />
                      <span>{item.label}</span>
                    </span>
                  </button>
                </div>
              );
            })}
          </div>
          <p className="chart__readout" role="status">
            {chosen ? `${chosen.label} is ${formatPercent(chosen.shareBasisPoints)} of this ${noun}.` : 'Tap a bar for its share.'}
          </p>
        </>
      )}
    </ChartFrame>
  );
}
