import { useMemo, useState } from 'react';
import { timeSeries, type PeriodRange } from '../../domain/analytics';
import type { ShareOf } from '../../domain/chartShares';
import { todayKey } from '../../domain/ledger';
import { useCloudQuery } from '../../hooks/useCloudQuery';
import { periodQuery } from '../../store/analyticsQueries';
import { useFinance } from '../../store/financeStore';
import { firstDayOfWeek } from '../../utils/calendar';
import { formatDate } from '../../utils/intl';
import { formatPeriod, type PeriodUnit } from '../finance/format';
import { DateField } from '../ui/DateField';
import type { ChartPoint, ChartSeries } from './BarChart';
import type { Side } from './ChartStack';
import { DayChart } from './DayChart';
import { LabelledSwitch } from './LabelledSwitch';
import { moneyScale } from './scale';
import { TimeChart } from './TimeChart';

const NAME: Record<PeriodUnit, string> = { year: 'Year', month: 'Month', week: 'Week', day: 'Day' };

interface PeriodChartProps {
  id: string;
  title: string;
  series: ChartSeries[];
  sides: readonly Side[];
  shareOf?: ShareOf;
  /** Also a single day, by category. Only where one kind of money is shown: two would be a pair of bars. */
  daily?: 'income' | 'expense';
}

/** Money over a year by month, or over a month or week by day. Which year, month, week or day is chosen in the chart, and it opens on the current one. */
export function PeriodChart({ id, title, series, sides, shareOf, daily }: PeriodChartProps) {
  const base = useFinance((s) => s.profile?.baseCurrency ?? 'INR');
  const quotes = useFinance((s) => s.rates.quotes);
  const today = todayKey();
  const [unit, setUnit] = useState<PeriodUnit>('year');
  /** Any day within the period chosen of each. Nothing chosen: the current one. */
  const [chosen, setChosen] = useState<Partial<Record<PeriodUnit, string>>>({});
  const day = chosen[unit] ?? today;
  const asked = useMemo(() => (unit === 'day' ? null : periodQuery({ kind: unit }, day)), [unit, day]);
  const { data, error } = useCloudQuery(asked?.key ?? null, () => asked?.load() ?? Promise.resolve([]));
  const range: PeriodRange | undefined = asked?.range;
  const points = useMemo((): ChartPoint[] => {
    if (!data || !range) return [];
    // Days and months still to come are left out: a line would fall to zero there.
    const all = timeSeries(data, range, base, quotes, today).filter((each) => each.bucket <= today);
    const every = all.length > 20 ? 3 : all.length > 14 ? 2 : 1;
    return all.map((each, index) => {
      const date = new Date(`${each.bucket}T00:00:00`);
      const short = unit === 'year' ? formatDate(date, { month: 'short' }).slice(0, 3) : unit === 'week' ? formatDate(date, { weekday: 'short' }) : String(date.getDate());
      return {
        key: each.bucket,
        label: (all.length - 1 - index) % every === 0 ? short : '',
        longLabel: formatDate(date, unit === 'year' ? { month: 'long', year: 'numeric' } : { weekday: 'short', day: 'numeric', month: 'short' }),
        values: { income: each.incomeMinor, expense: each.expenseMinor, savings: each.savingsMinor },
      };
    });
  }, [data, range, base, quotes, today, unit]);
  const units: PeriodUnit[] = daily ? ['year', 'month', 'week', 'day'] : ['year', 'month', 'week'];
  const lead = <LabelledSwitch caption="Period" className="chart-switch chart-switch--wide" label="Period of this chart" testPrefix="span-" value={unit} onChange={setUnit} options={units.map((value) => ({ value, label: NAME[value] }))} />;
  const aside = (
    <span className="labelled">
      <span className="labelled__caption" aria-hidden="true">
        {NAME[unit]}
      </span>
      <DateField key={unit} unit={unit} ariaLabel={NAME[unit]} value={day} max={today} onChange={(next) => setChosen((before) => ({ ...before, [unit]: next }))} testId={`chart-${unit}`} />
    </span>
  );
  const period = formatPeriod(unit, day, today, firstDayOfWeek());
  if (unit === 'day' && daily) return <DayChart id={id} title={title} day={day} measure={daily} lead={lead} aside={aside} />;
  return (
    <TimeChart
      id={id}
      step={unit === 'year' ? 'month' : 'day'}
      sides={sides}
      shareOf={shareOf}
      title={title}
      series={series}
      points={points}
      scale={moneyScale(base)}
      periodLabel={period}
      dates={range}
      emptyText={data ? `Nothing ${period === 'This week' ? 'this week' : unit === 'week' ? `from ${period}` : `in ${period}`}` : (error ?? 'Loading…')}
      lead={lead}
      aside={aside}
    />
  );
}
