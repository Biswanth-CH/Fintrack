import { useMemo } from 'react';
import type { BreakdownItem, PeriodRange } from '../../domain/analytics';
import type { SearchFilters } from '../../domain/customQuery';
import { chartKind } from '../../domain/uiPreferences';
import { useUiPreferences } from '../../store/uiPreferencesStore';
import { ChartKindSwitch } from './ChartKindSwitch';
import { OpenableChart } from './OpenableChart';
import { moneyScale } from './scale';

/** Totals by category as bars (the default), a line or a pie, remembered for each card. */
export function CategoryChart({ id, title, items, currency, emptyText, noun, range, green = false }: { /** The period the items are of. */ range: Pick<PeriodRange, 'from' | 'to'>; /** Its card, which remembers how it is drawn. */ id: string; green?: boolean; title: string; items: BreakdownItem[]; currency: string; emptyText: string; /** "spending" or "income", for the share of the bar touched. */ noun: string }) {
  const kind = useUiPreferences((p) => chartKind(p, id));
  const scale = moneyScale(currency);
  const { from, to } = range;
  const measure = green ? 'income' : 'expense';
  const filters = useMemo((): SearchFilters => ({ type: [measure], ...(from || to ? { date: [{ from, to }] } : {}) }), [from, to, measure]);
  return (
    <OpenableChart
      id={id}
      title={title}
      items={items}
      axis="category"
      axisLabel="Category"
      valueLabel="Amount"
      kind={kind}
      corner={<ChartKindSwitch id={id} value={kind} kinds={['bar', 'line', 'pie']} />}
      scale={scale}
      tone={measure}
      whole={`this ${noun}`}
      emptyText={emptyText}
      filters={filters}
      measure={measure}
    />
  );
}
