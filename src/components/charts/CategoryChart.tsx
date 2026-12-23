import { useMemo } from 'react';
import type { BreakdownItem, PeriodRange } from '../../domain/analytics';
import type { SearchFilters } from '../../domain/customQuery';
import { formatPercent } from '../../domain/plans';
import { chartKind } from '../../domain/uiPreferences';
import { useUiPreferences } from '../../store/uiPreferencesStore';
import { CategoryPlot } from './CategoryPlot';
import { ChartFrame } from './ChartFrame';
import { ChartKindSwitch } from './ChartKindSwitch';
import { moneyScale } from './scale';

/** Totals by category as bars (the default), a line or a pie, remembered for each card. */
export function CategoryChart({ id, title, items, currency, emptyText, noun, range, green = false }: { /** The period the items are of. */ range: Pick<PeriodRange, 'from' | 'to'>; /** Its card, which remembers how it is drawn. */ id: string; green?: boolean; title: string; items: BreakdownItem[]; currency: string; emptyText: string; /** "spending" or "income", for the share of the bar touched. */ noun: string }) {
  const kind = useUiPreferences((p) => chartKind(p, id));
  const scale = moneyScale(currency);
  const { from, to } = range;
  const measure = green ? 'income' : 'expense';
  const details = useMemo(() => {
    const filters: SearchFilters = { type: [measure], ...(from || to ? { date: [{ from, to }] } : {}) };
    return { filters, measure } as const;
  }, [from, to, measure]);
  return (
    <ChartFrame
      title={title}
      hasData={items.length > 0}
      emptyText={emptyText}
      columns={['Category', 'Amount', 'Share']}
      rows={items.map((item) => ({ key: item.key, cells: [item.label, scale.full(item.totalMinor), formatPercent(item.shareBasisPoints)] }))}
      corner={<ChartKindSwitch id={id} value={kind} kinds={['bar', 'line', 'pie']} />}
    >
      <CategoryPlot kind={kind} title={title} items={items} scale={scale} tone={measure} whole={`this ${noun}`} icons details={details} />
    </ChartFrame>
  );
}
