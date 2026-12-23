import { useMemo, useState } from 'react';
import type { BreakdownItem } from '../../domain/analytics';
import { buildChart, type Measure } from '../../domain/customChart';
import type { SearchFilters } from '../../domain/customQuery';
import { formatPercent } from '../../domain/plans';
import type { ChartKind } from '../../domain/uiPreferences';
import { useCloudQuery } from '../../hooks/useCloudQuery';
import { reportTransactions, useFinance } from '../../store/financeStore';
import { firstDayOfWeek } from '../../utils/calendar';
import { Modal } from '../Modal';
import { CategoryPlot } from './CategoryPlot';
import { ChartFrame } from './ChartFrame';
import { ChartKindButtons } from './ChartKindSwitch';
import type { Scale } from './scale';

interface SubcategoryChartProps {
  isOpen: boolean;
  onClose: () => void;
  category: BreakdownItem;
  /** Opens drawn like the chart it came from. */
  kind: ChartKind;
  scale: Scale;
  tone: 'income' | 'expense' | 'plain';
  filters: SearchFilters;
  measure: Exclude<Measure, 'both'>;
}

/** One category of a chart, split by its subcategories, over the same transactions. What has none is a bar of its own, so it adds up. */
export function SubcategoryChart({ isOpen, onClose, category, ...rest }: SubcategoryChartProps) {
  return (
    <Modal isOpen={isOpen} onClose={onClose} title={category.label}>
      <Body category={category} {...rest} />
    </Modal>
  );
}

function Body({ category, kind: first, scale, tone, filters, measure }: Omit<SubcategoryChartProps, 'isOpen' | 'onClose'>) {
  const [kind, setKind] = useState(first);
  const base = useFinance((s) => s.profile?.baseCurrency ?? 'INR');
  const quotes = useFinance((s) => s.rates.quotes);
  const asked: SearchFilters = { ...filters, category: [category.key] };
  const { data, error } = useCloudQuery(`by-subcategory|${JSON.stringify(asked)}`, () => reportTransactions(asked, 'subcategory'));
  const items = useMemo(() => {
    const chart = data && buildChart(data, { type: 'bar', x: 'subcategory', y: measure }, base, quotes, firstDayOfWeek());
    return chart && chart.ok ? (chart.items ?? []) : [];
  }, [data, measure, base, quotes]);
  if (!data) return <p className="page-subtitle" role="status">{error ?? 'Loading…'}</p>;
  return (
    <div data-testid="subcategory-chart">
      <ChartFrame
        title={scale.full(items.reduce((sum, item) => sum + item.totalMinor, 0))}
        hasData={items.length > 0}
        emptyText="Nothing here any more"
        columns={['Subcategory', measure === 'count' ? 'Transactions' : 'Amount', 'Share']}
        rows={items.map((item) => ({ key: item.key, cells: [item.label, scale.full(item.totalMinor), formatPercent(item.shareBasisPoints)] }))}
        corner={<ChartKindButtons value={kind} kinds={['bar', 'line', 'pie']} onChange={setKind} />}
      >
        <CategoryPlot kind={kind} title={`${category.label} by subcategory`} items={items} scale={scale} tone={tone} whole={category.label} swipeHint="Swipe the chart for more" />
      </ChartFrame>
    </div>
  );
}
