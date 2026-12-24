import { useMemo, type ReactNode } from 'react';
import { buildChart } from '../../domain/customChart';
import type { SearchFilters } from '../../domain/customQuery';
import { chartKind } from '../../domain/uiPreferences';
import { useCloudQuery } from '../../hooks/useCloudQuery';
import { reportTransactions, useFinance } from '../../store/financeStore';
import { useUiPreferences } from '../../store/uiPreferencesStore';
import { firstDayOfWeek } from '../../utils/calendar';
import { ChartKindSwitch } from './ChartKindSwitch';
import { OpenableChart } from './OpenableChart';
import { moneyScale } from './scale';

/** What was spent, or came in, on one day, by category, largest first. */
export function DayChart({ id, title, day, measure, lead, aside }: { lead: ReactNode; id: string; title: string; day: string; measure: 'income' | 'expense'; /** Which day is chosen there. */ aside: ReactNode }) {
  const kind = useUiPreferences((p) => chartKind(p, id));
  const base = useFinance((s) => s.profile?.baseCurrency ?? 'INR');
  const quotes = useFinance((s) => s.rates.quotes);
  const filters = useMemo((): SearchFilters => ({ type: [measure], date: [{ from: day, to: day }] }), [day, measure]);
  const { data, error } = useCloudQuery(`day|${measure}|${day}`, () => reportTransactions(filters, 'category'));
  const items = useMemo(() => {
    const chart = data && buildChart(data, { type: 'bar', x: 'category', y: measure }, base, quotes, firstDayOfWeek());
    return chart && chart.ok ? (chart.items ?? []) : [];
  }, [data, base, quotes, measure]);
  const scale = moneyScale(base);
  return (
    <OpenableChart
      id={id}
      total={data !== undefined && data !== null}
      title={title}
      items={items}
      axis="category"
      axisLabel="Category"
      valueLabel="Amount"
      kind={kind}
      corner={<ChartKindSwitch id={id} value={kind} kinds={['bar', 'line']} />}
      lead={lead}
      aside={aside}
      scale={scale}
      tone={measure}
      whole="this day"
      emptyText={data ? 'Nothing on this day' : (error ?? 'Loading…')}
      filters={filters}
      measure={measure}
    />
  );
}
