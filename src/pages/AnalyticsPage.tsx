
import { useMemo, useState } from 'react';
import { CalendarRange, LayoutGrid, PiggyBank, Target, TrendingDown, TrendingUp } from 'lucide-react';
import { EmptyAction, EmptyNote } from '../components/EmptyNote';
import type { ChartSeries } from '../components/charts/BarChart';
import { BreakdownList } from '../components/charts/BreakdownList';
import { ChartStack } from '../components/charts/ChartStack';
import { SwipeHint } from '../components/SwipeHint';
import { periodLevel } from '../components/charts/TimeChart';
import { PeriodChart } from '../components/charts/PeriodChart';
import { CategoryChart } from '../components/charts/CategoryChart';
import { DatedTitle } from '../components/finance/CardDates';
import { CardArt } from '../components/finance/CardArt';
import { CardHead } from '../components/finance/CardHead';
import { CustomReport } from '../components/finance/CustomReport';
import { CustomCards, type CustomCard } from '../components/finance/CustomCards';
import { formatDay } from '../components/finance/format';
import { Facts } from '../components/finance/Facts';
import { GoalCard } from '../components/finance/GoalCard';
import { BudgetBar } from '../components/finance/BudgetBar';
import { Ring } from '../components/finance/Ring';
import { PillBar } from '../components/motion/PillBar';
import { DateField } from '../components/ui/DateField';
import { Select } from '../components/ui/Select';
import { SkeletonBlock } from '../components/ui/Skeleton';
import { SkeletonHandoff } from '../components/ui/SkeletonHandoff';
import { breakdown, changeBasisPoints, rowsOfDay, summarize, timeSeries, type PeriodChoice, type PeriodRange } from '../domain/analytics';
import type { SearchFilters } from '../domain/customQuery';
import { isValidDateKey, monthRange, todayKey } from '../domain/ledger';
import { formatPercent } from '../domain/plans';
import { useGoals } from '../hooks/useGoals';
import { useBudgets } from '../hooks/useBudgets';
import { useCloudQuery } from '../hooks/useCloudQuery';
import { periodQuery, previousQuery, recentQuery, trendQuery } from '../store/analyticsQueries';
import { useFinance } from '../store/financeStore';
import type { DateKey, SummaryRow } from '../types/finance';
import type { AnalyticsView } from '../types/routes';
import { ANALYTICS_VIEWS } from '../utils/routes';
import { formatMoney } from '../utils/money';
import type { PageProps } from './pageProps';
import { formatDate } from '../utils/intl';

const VIEW_LABEL: Record<AnalyticsView, string> = { expense: 'Expense', overview: 'Overview', income: 'Income', budgets: 'Budgets', savings: 'Savings' };
const INCOME: ChartSeries = { key: 'income', label: 'Income', colorVar: '--series-1' };
const EXPENSE: ChartSeries = { key: 'expense', label: 'Expense', colorVar: '--series-2' };
const SAVINGS: ChartSeries = { key: 'savings', label: 'Savings', colorVar: '--series-3' };

const PERIODS: { value: PeriodChoice['kind']; label: string }[] = [
  { value: 'day', label: 'Day' },
  { value: 'week', label: 'This week' },
  { value: 'month', label: 'This month' },
  { value: 'year', label: 'This year' },
  { value: 'all', label: 'All time' },
  { value: 'custom', label: 'Custom range' },
];
const NO_ROWS: SummaryRow[] = [];

const monthName = (bucket: string) => formatDate(new Date(`${bucket}T00:00:00`), { month: 'long', year: 'numeric' });

/** What a period is compared with: its `name` after "than", and `when` for a figure of it, e.g. "last month", "Dec 13" and "on Dec 13". */
function earlierPeriod(kind: PeriodChoice['kind'], previous: PeriodRange, today: DateKey): { name: string; when: string } {
  if (kind === 'week' || kind === 'month' || kind === 'year') return { name: `last ${kind}`, when: `last ${kind}` };
  const from = dayName(previous.from ?? today, today);
  if (previous.from === previous.to) return { name: from, when: onDay(from) };
  const name = `${from} to ${dayName(previous.to ?? today, today)}`;
  return { name, when: `from ${name}` };
}

/** "today", "yesterday" or "Dec 13", inside a sentence. */
function dayName(day: DateKey, today: DateKey): string {
  const name = formatDay(day, today);
  return name === 'Today' || name === 'Yesterday' ? name.toLowerCase() : name;
}

const onDay = (name: string) => (name === 'today' || name === 'yesterday' ? name : `on ${name}`);

/** "₹24,000.00 spent ÷ 24 days so far this month". */
function averageNote(spent: string, days: number, kind: PeriodChoice['kind'], unfinished: boolean): string {
  const period = kind === 'week' ? 'this week' : kind === 'month' ? 'this month' : 'in this range';
  return `${spent} spent ÷ ${days} ${days === 1 ? 'day' : 'days'}${unfinished ? ' so far' : ''} ${period}`;
}

/** Nothing where there is nothing to compare with. */
function Change({ value, than, goodWhenUp }: { value: number | null; /** The earlier period, by name. */ than: string; goodWhenUp: boolean }) {
  if (value === null) return null;
  if (value === 0) return <span className="metric__note metric__note--quiet">Same as {than}</span>;
  const up = value > 0;
  const Icon = up ? TrendingUp : TrendingDown;
  return (
    <span className={`trend metric__note metric__note--${up === goodWhenUp ? 'good' : 'bad'}`}>
      <Icon size={16} aria-hidden="true" /> {formatPercent(Math.abs(value))} {up ? 'more' : 'less'} than {than}
    </span>
  );
}

const VIEW_TABS = ANALYTICS_VIEWS.map((value) => ({ value, label: VIEW_LABEL[value] }));

/**
 * Analytics, one section at a time, over a day, this week, month or year, all time or a custom range. Built only from
 * income and expense rows, so transfers and card payments never count.
 */
export function AnalyticsPage({ view, navigate }: PageProps & { view: AnalyticsView }) {
  const base = useFinance((s) => s.profile?.baseCurrency ?? 'INR');
  const rates = useFinance((s) => s.rates);
  const goals = useGoals();
  const { lines, overview: budgetTotals } = useBudgets();
  const today = todayKey();
  const [choice, setChoice] = useState<PeriodChoice>({ kind: 'month' });
  const [chosenDay, setChosenDay] = useState(today);
  const [customFrom, setCustomFrom] = useState(monthRange(today).from);
  const [customTo, setCustomTo] = useState(today);
  const [editing, setEditing] = useState(false);
  const asked = useMemo(() => {
    const period = periodQuery(choice, today);
    return { period, previous: previousQuery(period.range), trend: trendQuery(today), recent: recentQuery(today), year: periodQuery({ kind: 'year' }, today) };
  }, [choice, today]);
  const { range } = asked.period;
  const { previous } = asked;
  const trendRange = asked.trend.range;

  const current = useCloudQuery(asked.period.key, asked.period.load);
  const before = useCloudQuery(previous?.key ?? null, () => previous?.load() ?? Promise.resolve<SummaryRow[]>([]));
  const trend = useCloudQuery(asked.trend.key, asked.trend.load);
  const recent = useCloudQuery(asked.recent.key, asked.recent.load);
  // What the charts over time open on.
  const year = useCloudQuery(asked.year.key, asked.year.load);
  // The cards come in once, with every figure on them.
  const waiting = current.loading || trend.loading || recent.loading || year.loading || before.loading;

  const rows = current.data ?? NO_ROWS;
  const figures = useMemo(() => {
    const series = timeSeries(rows, range, base, rates.quotes, today);
    return {
      summary: summarize(rows, base, rates.quotes),
      dayCount: range.bucket === 'day' ? series.length : null,
      expenseByCategory: breakdown(rows, 'expense', 'category', base, rates.quotes),
      incomeByCategory: breakdown(rows, 'income', 'category', base, rates.quotes),
      incomeByAccount: breakdown(rows, 'income', 'account', base, rates.quotes),
    };
  }, [rows, range, base, rates, today]);
  const trendSeries = useMemo(() => timeSeries(trend.data ?? NO_ROWS, trendRange, base, rates.quotes, today), [trend.data, trendRange, base, rates, today]);
  const todaySpent = useMemo(() => (recent.data ? summarize(rowsOfDay(recent.data, today), base, rates.quotes).expenseMinor : null), [recent.data, base, rates, today]);
  const { summary } = figures;
  const prevSummary = useMemo(() => (before.data ? summarize(before.data, base, rates.quotes) : null), [before.data, base, rates]);
  const money = (v: number) => formatMoney(v, base);
  const periodName = choice.kind === 'custom' ? 'in this period' : choice.kind === 'day' ? onDay(dayName(choice.on, today)) : (PERIODS.find((p) => p.value === choice.kind)?.label.toLowerCase() ?? '');

  /** A figure's name with its period, and its dates behind a small button. */
  const dated = (what: string) => <DatedTitle title={`${what} ${periodName}`} dates={range} />;
  const setCustom = (from: string, to: string) => {
    setCustomFrom(from);
    setCustomTo(to);
    if (isValidDateKey(from) && isValidDateKey(to)) setChoice({ kind: 'custom', from, to });
  };
  const setDay = (on: string) => {
    if (!isValidDateKey(on)) return;
    setChosenDay(on);
    setChoice({ kind: 'day', on });
  };
  const earlier = previous ? earlierPeriod(choice.kind, previous.range, today) : { name: '', when: '' };
  const previousFact = (pick: (s: NonNullable<typeof prevSummary>) => number) => previous && prevSummary?.hasData && { label: earlier.name.charAt(0).toUpperCase() + earlier.name.slice(1), value: money(pick(prevSummary)) };

  const incomeFilters: SearchFilters = { type: ['income'], ...(range.from || range.to ? { date: [{ from: range.from, to: range.to }] } : {}) };

  const cardsFor = (section: AnalyticsView): CustomCard[] => {
    switch (section) {
      case 'expense':
        return [
          {
            id: 'expense.period',
            title: 'Expense for the period',
            content: (
              <section className="card summary card--art card--trend metric--expense" data-testid="period-expense">
                <CardArt kind="fall" />
                <CardHead
                  title={dated('Spent')}
                  value={money(summary.expenseMinor)}
                />
                {choice.kind !== 'day' && (
                  <div className="card-split">
                    <Facts
                      row
                      items={[
                        figures.dayCount !== null && figures.dayCount > 0 && { label: 'Avg expense per day', value: money(Math.round(summary.expenseMinor / figures.dayCount)), info: averageNote(money(summary.expenseMinor), figures.dayCount, choice.kind, range.to !== null && range.to > today) },
                        { label: 'Today’s expense', value: <span data-testid="today-expense">{todaySpent === null ? '…' : money(todaySpent)}</span> },
                      ]}
                    />
                  </div>
                )}
                {previous && <Change value={prevSummary ? changeBasisPoints(summary.expenseMinor, prevSummary.expenseMinor) : null} than={earlier.name} goodWhenUp={false} />}
              </section>
            ),
          },
          { id: 'expense.category', title: 'Expense by category', content: <section className="card"><CategoryChart id="expense.category" range={range} title="Expense by category" items={figures.expenseByCategory} currency={base} noun="spending" emptyText="No expense in this period" /></section> },
          { id: 'expense.trend', title: 'Expense over time', content: <section className="card"><PeriodChart id="expense.trend" title="Expense over time" series={[EXPENSE]} sides={['expense']} daily="expense" /></section> },
        ];
      case 'overview':
        return [
          { id: 'overview.custom', title: 'Custom report', content: <CustomReport onOpen={(id) => navigate({ name: 'transaction', id })} /> },
          {
            id: 'overview.summary',
            title: 'Summary',
            content: (
              <section className="card summary card--art card--trend">
                <CardArt kind="both" />
                <CardHead
                  title={dated('Left over')}
                  value={money(summary.savingsMinor)}
                  tone={summary.savingsMinor < 0 ? 'expense' : undefined}
                  note={summary.savingsRateBasisPoints !== null && `${summary.savingsRateBasisPoints < 0 ? '−' : ''}${formatPercent(Math.abs(summary.savingsRateBasisPoints))} of income`}
                />
                <div className="card-split">
                  <Facts
                    row
                    items={[
                      { label: 'Income', value: money(summary.incomeMinor), tone: 'income' },
                      { label: 'Expense', value: money(summary.expenseMinor), tone: 'expense' },
                    ]}
                  />
                </div>
              </section>
            ),
          },
          { id: 'overview.compare', title: 'Income and expense', content: <section className="card"><PeriodChart id="overview.compare" title="Income and expense" series={[INCOME, EXPENSE]} sides={['expense', 'income']} shareOf="income" /></section> },
          {
            id: 'overview.months',
            title: 'Month by month',
            content: (
              <section className="card" aria-label="Month by month">
                <ChartStack id="overview.months" title="Month by month">
                  {(open) => (
                    <>
                      <CardHead title={<span role="heading" aria-level={2}>Month by month</span>} value={<span className="card-head__small">left over</span>} />
                      <ul className="months">
                        {trendSeries
                          .map((p, index) => ({ p, change: changeBasisPoints(p.expenseMinor, trendSeries[index - 1]?.expenseMinor ?? 0) }))
                          .slice(-4)
                          .reverse()
                          .map(({ p, change }) => (
                            <li key={p.bucket} className="months__item" onClick={p.incomeMinor || p.expenseMinor ? () => open(periodLevel(monthName(p.bucket), p.bucket, 'month', p.expenseMinor ? ['expense', 'income'] : ['income', 'expense']), 'bar') : undefined} data-testid="month-row">
                              <div className="months__head">
                                <h3 className="months__name">
                                  <button type="button" className="chart__row-open" disabled={!p.incomeMinor && !p.expenseMinor}>
                                    {monthName(p.bucket)}
                                  </button>
                                </h3>
                                <span className={`months__kept${p.savingsMinor < 0 ? ' amount--expense' : ''}`}>{money(p.savingsMinor)}</span>
                              </div>
                              <div className="months__flows">
                                <span>
                                  <span className="chart__swatch" style={{ background: 'var(--series-1)' }} aria-hidden="true" /> Income {money(p.incomeMinor)}
                                </span>
                                <span>
                                  <span className="chart__swatch" style={{ background: 'var(--series-2)' }} aria-hidden="true" /> Expense {money(p.expenseMinor)}
                                </span>
                              </div>
                              {change !== null && change !== 0 && (
                                <span className={`trend metric__note metric__note--${change < 0 ? 'good' : 'bad'}`}>
                                  {change > 0 ? <TrendingUp size={16} aria-hidden="true" /> : <TrendingDown size={16} aria-hidden="true" />} Spent {formatPercent(Math.abs(change))} {change > 0 ? 'more' : 'less'} than the month before
                                </span>
                              )}
                            </li>
                          ))}
                      </ul>
                      <SwipeHint>Tap a month for details</SwipeHint>
                    </>
                  )}
                </ChartStack>
              </section>
            ),
          },
        ];
      case 'income':
        return [
          {
            id: 'income.period',
            title: 'Income for the period',
            content: (
              <section className="card summary card--art card--trend metric--income">
                <CardArt kind="rise" />
                <CardHead title={dated('Income')} value={money(summary.incomeMinor)} tone="income" note={previous && prevSummary && prevSummary.incomeMinor > 0 && `${money(prevSummary.incomeMinor)} ${earlier.when}`} />
                {previous && <Change value={prevSummary ? changeBasisPoints(summary.incomeMinor, prevSummary.incomeMinor) : null} than={earlier.name} goodWhenUp />}
              </section>
            ),
          },
          { id: 'income.source', title: 'Income by source', content: <section className="card"><CategoryChart id="income.source" range={range} green title="Income by source" items={figures.incomeByCategory} currency={base} noun="income" emptyText="No income in this period" /></section> },
          { id: 'income.account', title: 'Income by account', content: <BreakdownList dates={range} filters={incomeFilters} title="Income by account" items={figures.incomeByAccount} currency={base} emptyText="No income in this period" /> },
          { id: 'income.year', title: 'Income over time', content: <section className="card"><PeriodChart id="income.year" title="Income over time" series={[INCOME]} sides={['income']} daily="income" /></section> },
        ];
      case 'budgets': {
        const limited = lines.filter((line) => line.limitMinor !== null).sort((a, b) => b.usedBasisPoints - a.usedBasisPoints);
        const used = budgetTotals.allocatedMinor > 0 ? Math.round((budgetTotals.spentMinor / budgetTotals.allocatedMinor) * 10_000) : 0;
        return [
          {
            id: 'budgets.total',
            title: 'All budgets',
            content: (
              <section className="card summary card--pad">
                <CardArt kind="pad" />
                <h2 className="card__title">All budgets this month</h2>
                {limited.length === 0 ? (
                  <EmptyNote icon={PiggyBank} text="No budgets yet" />
                ) : (
                  <div className="ring-hero">
                    <Ring size={100} basisPoints={used} tone={used > 10_000 ? 'over' : used >= 8000 ? 'near' : 'ok'} label={`${formatPercent(used)} of all budgets used`} />
                    <Facts items={[{ label: 'Spent', value: money(budgetTotals.spentMinor) }, { label: 'Limit', value: money(budgetTotals.allocatedMinor) }, { label: budgetTotals.remainingMinor < 0 ? 'Over by' : 'Remaining', value: money(Math.abs(budgetTotals.remainingMinor)), tone: budgetTotals.remainingMinor < 0 ? 'expense' : undefined }]} />
                  </div>
                )}
                <button type="button" className="button button--ghost button--small" onClick={() => navigate({ name: 'budgets' })}>
                  Budgets
                </button>
              </section>
            ),
          },
          {
            id: 'budgets.each',
            title: 'Each budget',
            content: (
              <section className="card card--pad" aria-label="Each budget">
                <CardArt kind="pad" />
                <h2 className="card__title">Each budget this month</h2>
                {limited.length === 0 ? (
                  <EmptyNote icon={PiggyBank} text="Set a monthly limit to track it" />
                ) : (
                  <ul className="budget-rows">
                    {limited.map((line) => (
                      <li key={line.category.id}>
                        <BudgetBar line={line} listed />
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            ),
          },
        ];
      }
      case 'savings':
        return [
          {
            id: 'savings.rate',
            title: 'Savings rate',
            content: (
              <section className="card summary card--piggy">
                <CardArt kind="piggy" level={summary.savingsRateBasisPoints ?? 0} />
                <CardHead
                  title={dated('Kept')}
                  value={money(summary.savingsMinor)}
                  tone={summary.savingsMinor < 0 ? 'expense' : undefined}
                  note={summary.savingsRateBasisPoints !== null && summary.savingsRateBasisPoints >= 0 && `${formatPercent(summary.savingsRateBasisPoints)} of income`}
                />
                <Facts items={[{ label: 'Income', value: money(summary.incomeMinor) }, previousFact((s) => s.savingsMinor)]} />
                {summary.savingsRateBasisPoints === null && <p className="metric__note">No income in this period</p>}
              </section>
            ),
          },
          {
            id: 'savings.goals',
            title: 'Goal progress',
            content: (
              <section className="group" aria-label="Goal progress">
                <h2 className="group__title">Goal progress</h2>
                {goals.length === 0 ? <div className="card"><EmptyNote icon={Target} text="No savings goals yet" action={<EmptyAction label="Add goal" name="Open savings goals to add one" onPress={() => navigate({ name: 'goals' })} />} /></div> : <div className="goal-grid">{goals.map((goal) => <GoalCard key={goal.id} goal={goal} onOpen={() => navigate({ name: 'goal', id: goal.id })} />)}</div>}
              </section>
            ),
          },
          { id: 'savings.year', title: 'Savings over time', content: <section className="card"><PeriodChart id="savings.year" title="Savings over time" series={[SAVINGS]} sides={['expense', 'income']} shareOf="income" /></section> },
        ];
    }
  };

  return (
    <div className="page">
      <PillBar kind="tabs" options={VIEW_TABS} value={view} onChange={(next) => navigate({ name: 'analytics', view: next }, { replace: true })} label="Analytics section" testPrefix="view-" />
      <div className="toolbar">
        <Select
          compact
          icon={<CalendarRange size={16} aria-hidden="true" />}
          ariaLabel="Period"
          value={choice.kind}
          options={PERIODS}
          onChange={(kind) => (kind === 'custom' ? setCustom(customFrom, customTo) : kind === 'day' ? setDay(chosenDay) : setChoice({ kind }))}
          testId="analytics-filter"
        />
        {!editing && (
          <button type="button" className="link-button" onClick={() => setEditing(true)} aria-label="Edit cards" data-testid="edit-analytics">
            <LayoutGrid size={16} aria-hidden="true" /> Edit
          </button>
        )}
      </div>
      {choice.kind === 'day' && <DateField ariaLabel="Day" value={choice.on} max={today} onChange={setDay} testId="period-day" />}
      {choice.kind === 'custom' && (
        <div className="field-pair">
          <DateField ariaLabel="From" value={customFrom} max={customTo} onChange={(from) => setCustom(from, customTo)} testId="period-from" />
          <DateField ariaLabel="To" value={customTo} min={customFrom} onChange={(to) => setCustom(customFrom, to)} testId="period-to" />
        </div>
      )}

      {current.error && <p className="inline-alert">{current.error}</p>}
      <SkeletonHandoff
        loading={waiting}
        skeleton={
          <div className="skeleton-page" role="status" aria-busy="true">
            <span className="visually-hidden">Loading charts…</span>
            <SkeletonBlock height={148} radius={24} />
            <SkeletonBlock height={188} radius={24} />
            <SkeletonBlock height={340} radius={24} />
          </div>
        }
      >
        <div className={"analytics-section"} key={view} role="tabpanel" aria-label={VIEW_LABEL[view]}>
          {summary.missingCurrencies.length > 0 && <p className="inline-note">{summary.missingCurrencies.join(', ')} amounts not included (no exchange rate).</p>}
          <CustomCards screen="analytics" cards={cardsFor(view)} editing={editing} onDone={() => setEditing(false)} />
        </div>
      </SkeletonHandoff>
    </div>
  );
}
