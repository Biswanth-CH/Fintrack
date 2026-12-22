import { useState } from 'react';
import { ChartColumn, ChartPie } from 'lucide-react';
import { topSlices, type BreakdownItem } from '../../domain/analytics';
import { formatPercent } from '../../domain/plans';
import { updateUiPreferences, useUiPreferences } from '../../store/uiPreferencesStore';
import { formatMoney } from '../../utils/money';
import { CategoryIcon } from '../finance/icons';
import { ChartFrame } from './ChartFrame';
import { DonutChart } from './DonutChart';

const PLOT = 200;
const SLICE_COLORS = ['--series-1', '--series-2', '--series-3', '--series-4', '--series-5'];

/** Room a vertical amount needs, in px, at the size used on the bars. */
function textLength(text: string): number {
  return text.length * 7.6 + 16;
}

/**
 * Expense by category, largest first. Bars are the default: the amount runs up the bar when it fits
 * and stands on top of it when it doesn't. Many categories scroll sideways instead of shrinking.
 */
export function CategoryChart({ title, items, currency, emptyText }: { title: string; items: BreakdownItem[]; currency: string; emptyText: string }) {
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
        <div className="segmented segmented--compact chart-switch" role="radiogroup" aria-label="Chart type">
          {(['bar', 'pie'] as const).map((value) => {
            const Icon = value === 'bar' ? ChartColumn : ChartPie;
            return (
              <button key={value} type="button" role="radio" aria-checked={kind === value} className={`segmented__option${kind === value ? ' is-active' : ''}`} onClick={() => updateUiPreferences(() => ({ categoryChart: value }))} data-testid={`chart-${value}`}>
                <Icon size={16} aria-hidden="true" /> {value === 'bar' ? 'Bars' : 'Pie'}
              </button>
            );
          })}
        </div>
      }
    >
      {kind === 'pie' ? (
        <DonutChart label={title} currency={currency} slices={topSlices(items, SLICE_COLORS.length).map((item, index) => ({ ...item, colorVar: SLICE_COLORS[index] ?? '--series-other' }))} />
      ) : (
        <>
          <div className="lime-bars" data-gesture="" role="list" aria-label={title} data-testid="category-bars">
            {items.map((item) => {
              const amount = formatMoney(item.totalMinor, currency);
              const height = Math.max(4, (item.totalMinor / largest) * PLOT);
              const inside = height >= textLength(amount);
              return (
                <div key={item.key} role="listitem" className="lime-bars__slot">
                  <button type="button" className={`lime-bars__column${picked === item.key ? ' is-picked' : ''}`} onClick={() => setPicked((current) => (current === item.key ? null : item.key))} aria-pressed={picked === item.key} aria-label={`${item.label}: ${amount}, ${formatPercent(item.shareBasisPoints)}`} data-testid="category-bar">
                    <span className="lime-bars__plot" style={{ height: PLOT }}>
                      {!inside && <span className="lime-bars__amount">{amount}</span>}
                      <span className="lime-bars__bar" style={{ height }}>
                        {inside && <span className="lime-bars__amount lime-bars__amount--inside">{amount}</span>}
                      </span>
                    </span>
                    <span className="lime-bars__label">
                      {item.icon && <CategoryIcon name={item.icon} size={16} />}
                      <span>{item.label}</span>
                    </span>
                  </button>
                </div>
              );
            })}
          </div>
          <p className="chart__readout" role="status">
            {chosen ? `${chosen.label} is ${formatPercent(chosen.shareBasisPoints)} of this spending.` : 'Tap a bar for its share.'}
          </p>
        </>
      )}
    </ChartFrame>
  );
}
