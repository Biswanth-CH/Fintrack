import type { ReactNode } from 'react';
import { topSlices, type BreakdownItem } from '../../domain/analytics';
import { canOpen, type GroupAxis } from '../../domain/customChart';
import type { SearchFilters } from '../../domain/customQuery';
import { formatPercent } from '../../domain/plans';
import type { ChartKind } from '../../domain/uiPreferences';
import { datesOf } from '../finance/CardDates';
import { CategoryPlot } from './CategoryPlot';
import { ChartFrame } from './ChartFrame';
import { ChartStack, MOST_BARS, useGroupLevel, type Side } from './ChartStack';
import type { Scale } from './scale';

interface OpenableChartProps {
  /** Its card, which remembers amounts or percentages. */
  id: string;
  title: string;
  items: BreakdownItem[];
  /** What the items are, e.g. categories. */
  axis: GroupAxis;
  /** What the first column of the table is called. */
  axisLabel: string;
  valueLabel: string;
  kind: ChartKind;
  corner?: ReactNode;
  /** Always below the title. */
  lead?: ReactNode;
  /** Among its options, also when there is nothing to show. */
  aside?: ReactNode;
  /** What it all adds up to, unless that stands above it already. */
  total?: boolean;
  scale: Scale;
  tone: 'income' | 'expense' | 'plain';
  /** What each share is a share of, e.g. "this spending". */
  whole: string;
  emptyText: string;
  /** The transactions the chart was made of. */
  filters: SearchFilters;
  measure: Side;
}

/** A chart by category or the like, whose bars, points or slices open into what is inside them. */
export function OpenableChart({ id, title, items, axis, axisLabel, valueLabel, kind, corner, lead, aside, total = false, scale, tone, whole, emptyText, filters, measure }: OpenableChartProps) {
  const levelOf = useGroupLevel();
  return (
    // Other transactions: whatever was opened belonged to the ones before.
    <ChartStack id={id} key={JSON.stringify(filters)} title={title}>
      {(open) => (
        <ChartFrame title={title} dates={datesOf(filters)} hasData={items.length > 0} emptyText={emptyText} columns={[axisLabel, valueLabel, 'Share']} rows={items.map((item) => ({ key: item.key, open: canOpen(item.key) ? () => open(levelOf(axis, item, filters, measure, whole), kind) : undefined, cells: [item.label, scale.full(item.totalMinor), formatPercent(item.shareBasisPoints)] }))} corner={corner} unit={scale.unit} note={total && <p className="chart__readout" data-testid="chart-total"><strong>{scale.full(items.reduce((sum, item) => sum + item.totalMinor, 0))}</strong> {measure === 'income' ? 'income' : 'spent'}</p>} lead={lead} aside={aside} asideAlways={Boolean(aside)}>
          <CategoryPlot kind={kind} title={title} items={axis === 'description' ? topSlices(items, MOST_BARS) : items} scale={scale} tone={tone} whole={whole} icons={axis === 'category'} onOpen={(item) => open(levelOf(axis, item, filters, measure, whole), kind)} />
        </ChartFrame>
      )}
    </ChartStack>
  );
}
