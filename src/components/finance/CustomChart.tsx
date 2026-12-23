import { useMemo } from 'react';
import { SearchX } from 'lucide-react';
import { buildChart, isTime, type Axis, type Measure, type ReportRow, type ReportShape } from '../../domain/customChart';
import { useFinance } from '../../store/financeStore';
import { firstDayOfWeek } from '../../utils/calendar';
import { formatDate } from '../../utils/intl';
import { BarChart, type ChartSeries } from '../charts/BarChart';
import { CategoryPlot } from '../charts/CategoryPlot';
import { ChartFrame } from '../charts/ChartFrame';
import { COUNT_SCALE, moneyScale } from '../charts/scale';
import type { SearchFilters } from '../../domain/customQuery';
import { formatPercent } from '../../domain/plans';
import { EmptyNote } from '../EmptyNote';

export const AXIS_LABEL: Record<Axis, string> = { day: 'Day', week: 'Week', month: 'Month', year: 'Year', category: 'Category', subcategory: 'Subcategory', account: 'Account', method: 'Payment', type: 'Type' };
export const MEASURE_LABEL: Record<Measure, string> = { expense: 'Expense', income: 'Income', both: 'Both', count: 'Transactions' };
const NAME: Record<Measure, string> = { ...MEASURE_LABEL, both: 'Income and expense' };
const SERIES: Record<'income' | 'expense' | 'count', ChartSeries> = {
  income: { key: 'income', label: 'Income', colorVar: '--series-1', inkVar: '--series-ink-1' },
  expense: { key: 'expense', label: 'Expense', colorVar: '--series-2', inkVar: '--series-ink-2' },
  count: { key: 'count', label: 'Transactions', colorVar: '--series-3', inkVar: '--series-ink-3' },
};
const TIME: Record<'day' | 'week' | 'month' | 'year', { short: Intl.DateTimeFormatOptions; long: Intl.DateTimeFormatOptions }> = {
  day: { short: { day: 'numeric', month: 'short' }, long: { day: 'numeric', month: 'long', year: 'numeric' } },
  week: { short: { day: 'numeric', month: 'short' }, long: { day: 'numeric', month: 'long', year: 'numeric' } },
  month: { short: { month: 'short' }, long: { month: 'long', year: 'numeric' } },
  year: { short: { year: 'numeric' }, long: { year: 'numeric' } },
};

/** What the custom report fetched, drawn as asked. */
export function CustomChart({ rows, shape, filters }: { rows: readonly ReportRow[]; shape: ReportShape; filters: SearchFilters }) {
  const base = useFinance((s) => s.profile?.baseCurrency ?? 'INR');
  const quotes = useFinance((s) => s.rates.quotes);
  const chart = useMemo(() => buildChart(rows, shape, base, quotes, firstDayOfWeek()), [rows, shape, base, quotes]);
  const { x, y, type } = shape;
  const points = useMemo(() => {
    if (!chart.ok || !chart.points || !isTime(x)) return [];
    // At most six names fit under a chart, or twelve short ones.
    const every = Math.ceil(chart.points.length / (x === 'month' ? 12 : 6));
    const { short, long } = TIME[x];
    return chart.points.map(({ key, values }, index) => {
      const date = new Date(`${key}T00:00:00`);
      const longLabel = formatDate(date, long);
      return { key, label: index % every === 0 ? formatDate(date, short) : '', longLabel: x === 'week' ? `Week of ${longLabel}` : longLabel, values };
    });
  }, [chart, x]);
  if (!chart.ok) return <p className="inline-note">Too many days for one chart. Add a date filter, or choose Week or Month.</p>;
  const scale = y === 'count' ? COUNT_SCALE : moneyScale(base);
  const title = `${NAME[y]} by ${AXIS_LABEL[x].toLowerCase()}`;
  const empty = 'Nothing matches these filters';
  const { items } = chart;
  return (
    <>
      {chart.missingCurrencies.length > 0 && <p className="inline-note">{chart.missingCurrencies.join(', ')} amounts not included (no exchange rate).</p>}
      {(items ?? points).length === 0 ? (
        <EmptyNote icon={SearchX} text={empty} />
      ) : items ? (
        <ChartFrame title={title} hasData emptyText={empty} columns={[AXIS_LABEL[x], NAME[y], 'Share']} rows={items.map((item) => ({ key: item.key, cells: [item.label, scale.full(item.totalMinor), formatPercent(item.shareBasisPoints)] }))}>
          <CategoryPlot kind={type === 'table' ? 'bar' : type} title={title} items={items} scale={scale} tone={y === 'income' ? 'income' : y === 'count' ? 'plain' : 'expense'} whole="the total" icons={x === 'category'} swipeHint="Swipe the chart for more" details={x === 'category' && y !== 'both' ? { filters, measure: y } : undefined} />
        </ChartFrame>
      ) : (
        <BarChart kind={type === 'line' ? 'line' : 'bar'} title={title} series={y === 'both' ? [SERIES.income, SERIES.expense] : [SERIES[y]]} points={points} scale={scale} periodLabel="In total" emptyText={empty} />
      )}
    </>
  );
}
