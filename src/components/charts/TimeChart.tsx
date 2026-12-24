import { within, type SearchFilters } from '../../domain/customQuery';
import { endOf, type TIMES } from '../../domain/customChart';
import { chartKind } from '../../domain/uiPreferences';
import { useUiPreferences } from '../../store/uiPreferencesStore';
import { datesOf } from '../finance/CardDates';
import { BarChart, type BarChartProps } from './BarChart';
import { ChartStack, type Level, type Side } from './ChartStack';

const NO_FILTERS: SearchFilters = {};

/** A day, week, month or year that starts on `from`, with the categories and descriptions it is made of. */
export const periodLevel = (label: string, from: string, step: (typeof TIMES)[number], sides: readonly Side[], filters: SearchFilters = NO_FILTERS): Level => ({ label, filters: within(filters, from, endOf(from, step)), splits: ['category', 'description'], sides });

/** Bars or a line over time. A day, week, month or year tapped opens into the categories and descriptions it is made of. */
export function TimeChart({ step, sides, filters = NO_FILTERS, ...chart }: Omit<BarChartProps, 'onOpen'> & { /** How long each bar is. */ step: (typeof TIMES)[number]; sides: readonly Side[]; filters?: SearchFilters }) {
  const saved = useUiPreferences((p) => chartKind(p, chart.id ?? ''));
  return (
    <ChartStack id={chart.id ?? ''} key={JSON.stringify(filters)} title={chart.title}>
      {(open) => (
        <BarChart
          {...chart}
          dates={chart.dates ?? datesOf(filters)}
          onOpen={(point) => {
            // Starts on the side that has something.
            const order = [...sides].sort((a, b) => Number((point.values[b] ?? 0) !== 0) - Number((point.values[a] ?? 0) !== 0));
            open(periodLevel(point.longLabel, point.key, step, order, filters), chart.kind ?? saved);
          }}
        />
      )}
    </ChartStack>
  );
}
