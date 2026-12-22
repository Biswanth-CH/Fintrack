import { useMemo, useRef, useState } from 'react';
import { ChevronDown, LayoutGrid, SlidersHorizontal, TrendingDown, TrendingUp } from 'lucide-react';
import { BarChart, type ChartPoint, type ChartSeries } from '../components/charts/BarChart';
import { BreakdownList } from '../components/charts/BreakdownList';
import { CategoryChart } from '../components/charts/CategoryChart';
import { DonutChart } from '../components/charts/DonutChart';
import { LineChart } from '../components/charts/LineChart';
import { CustomCards, type CustomCard } from '../components/finance/CustomCards';
import { Facts } from '../components/finance/Facts';
import { GoalCard } from '../components/finance/GoalCard';
import { Ring } from '../components/finance/Ring';
import { PillTabs } from '../components/motion/PillTabs';
import { SkeletonBlock } from '../components/ui/Skeleton';
import { SkeletonHandoff } from '../components/ui/SkeletonHandoff';
import { ACCOUNT_KIND_LABEL, breakdown, changeBasisPoints, periodRange, previousRange, rowsOfDay, spendingByAccountKind, summarize, timeSeries, type PeriodChoice, type PeriodRange, type SeriesPoint } from '../domain/analytics';
import { isValidDateKey, monthRange, todayKey } from '../domain/ledger';
import { addDays, formatPercent } from '../domain/plans';
import { useBudgets } from '../hooks/useBudgets';
import { useCloudQuery } from '../hooks/useCloudQuery';
import { ledgerSummary } from '../services/cloud/planService';
import { useFinance } from '../store/financeStore';
import type { SummaryRow } from '../types/finance';
import type { AnalyticsView } from '../types/routes';
import { ANALYTICS_VIEWS } from '../utils/routes';
import { formatMoney } from '../utils/money';
import type { PageProps } from './pageProps';

const VIEW_LABEL: Record<AnalyticsView, string> = { expense: 'Expense', overview: 'Overview', income: 'Income', budgets: 'Budgets', payments: 'Payments', savings: 'Savings' };
const INCOME: ChartSeries = { key: 'income', label: 'Income', colorVar: '--series-1' };
const EXPENSE: ChartSeries = { key: 'expense', label: 'Expense', colorVar: '--series-2' };
const SAVINGS: ChartSeries = { key: 'savings', label: 'Savings', colorVar: '--series-3' };
const KIND_COLOR: Record<string, string> = { bank: '--series-1', wallet: '--series-2', cash: '--series-3', credit_card: '--series-4' };
const NO_ROWS: SummaryRow[] = [];

function toPoints(series: SeriesPoint[], bucket: 'day' | 'month'): ChartPoint[] {
  const every = Math.max(1, Math.ceil(series.length / 6));
  return series.map((p, index) => {
    const date = new Date(`${p.bucket}T00:00:00`);
    const short = bucket === 'day' ? String(date.getDate()) : date.toLocaleDateString(undefined, { month: 'short' });
    const long = bucket === 'day' ? date.toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' }) : date.toLocaleDateString(undefined, { month: 'long', year: 'numeric' });
    return { key: p.bucket, label: index % every === 0 ? short : '', longLabel: long, values: { income: p.incomeMinor, expense: p.expenseMinor, savings: p.savingsMinor } };
  });
}

function rangeLabel(range: PeriodRange): string {
  if (!range.from || !range.to) return 'All time';
  const f = (d: string) => new Date(`${d}T00:00:00`).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
  return `${f(range.from)} – ${f(range.to)}`;
}

function Change({ value, goodWhenUp }: { value: number | null; goodWhenUp: boolean }) {
  if (value === null) return <span className="metric__note">No earlier data to compare</span>;
  if (value === 0) return <span className="metric__note">Same as the previous period</span>;
  const up = value > 0;
  const Icon = up ? TrendingUp : TrendingDown;
  return (
    <span className={`trend metric__note metric__note--${up === goodWhenUp ? 'good' : 'bad'}`}>
      <Icon size={16} aria-hidden="true" /> {formatPercent(Math.abs(value))} {up ? 'more' : 'less'} than the previous period
    </span>
  );
}

const VIEW_TABS = ANALYTICS_VIEWS.map((value) => ({ value, label: VIEW_LABEL[value] }));

/**
 * Analytics, one section at a time, over This Month, All Time or a custom range. Built only from
 * income and expense rows, so transfers and card payments never count.
 */
export function AnalyticsPage({ view, navigate }: PageProps & { view: AnalyticsView }) {
  const base = useFinance((s) => s.profile?.baseCurrency ?? 'INR');
  const rates = useFinance((s) => s.rates);
  const goals = useFinance((s) => s.goals);
  const { lines, overview: budgetTotals } = useBudgets();
  const today = todayKey();
  const [choice, setChoice] = useState<PeriodChoice>({ kind: 'month' });
  const [customFrom, setCustomFrom] = useState(monthRange(today).from);
  const [customTo, setCustomTo] = useState(today);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [editing, setEditing] = useState(false);
  const range = useMemo(() => periodRange(choice, today), [choice, today]);
  const previous = useMemo(() => previousRange(range), [range]);
  const trendRange: PeriodRange = useMemo(() => ({ from: `${addDays(monthRange(today).from, -335).slice(0, 7)}-01`, to: monthRange(today).to, bucket: 'month' }), [today]);
  // The period's own rows already hold today when they are by day; ask only when they don't.
  const holdsToday = range.bucket === 'day' && range.from !== null && range.to !== null && range.from <= today && today <= range.to;

  const current = useCloudQuery(`${range.from}|${range.to}|${range.bucket}`, () => ledgerSummary(range.from, range.to, range.bucket));
  const before = useCloudQuery(previous ? `${previous.from}|${previous.to}` : null, () => (previous ? ledgerSummary(previous.from, previous.to, 'month') : Promise.resolve<SummaryRow[]>([])));
  const trend = useCloudQuery(`trend|${trendRange.from}`, () => ledgerSummary(trendRange.from, trendRange.to, 'month'));
  const day = useCloudQuery(holdsToday ? null : `today|${today}`, () => ledgerSummary(today, today, 'day'));

  const rows = current.data ?? NO_ROWS;
  const figures = useMemo(() => {
    const series = timeSeries(rows, range, base, rates.quotes, today);
    return {
      summary: summarize(rows, base, rates.quotes),
      points: toPoints(series, range.bucket),
      dayCount: range.bucket === 'day' ? series.length : null,
      expenseByCategory: breakdown(rows, 'expense', 'category', base, rates.quotes),
      expenseByAccount: breakdown(rows, 'expense', 'account', base, rates.quotes),
      incomeByCategory: breakdown(rows, 'income', 'category', base, rates.quotes),
      incomeByAccount: breakdown(rows, 'income', 'account', base, rates.quotes),
      byKind: spendingByAccountKind(rows, base, rates.quotes),
    };
  }, [rows, range, base, rates, today]);
  const trendSeries = useMemo(() => timeSeries(trend.data ?? NO_ROWS, trendRange, base, rates.quotes, today), [trend.data, trendRange, base, rates, today]);
  const trendPoints = useMemo(() => toPoints(trendSeries, 'month'), [trendSeries]);
  const todayRows = holdsToday ? rowsOfDay(rows, today) : (day.data ?? null);
  const todaySpent = useMemo(() => (todayRows ? summarize(todayRows, base, rates.quotes) : null), [todayRows, base, rates]);
  const todayTop = useMemo(() => (todayRows ? breakdown(todayRows, 'expense', 'category', base, rates.quotes)[0] : undefined), [todayRows, base, rates]);
  const { summary, points } = figures;
  const prevSummary = useMemo(() => (before.data ? summarize(before.data, base, rates.quotes) : null), [before.data, base, rates]);
  const money = (v: number) => formatMoney(v, base);
  const periodName = choice.kind === 'month' ? 'this month' : choice.kind === 'all' ? 'all time' : 'in this period';

  // Slide in from the side the chosen section sits on.
  const last = useRef({ view, slide: '' });
  if (last.current.view !== view) last.current = { view, slide: ANALYTICS_VIEWS.indexOf(view) > ANALYTICS_VIEWS.indexOf(last.current.view) ? 'slide-next' : 'slide-prev' };

  const setCustom = (from: string, to: string) => {
    setCustomFrom(from);
    setCustomTo(to);
    if (isValidDateKey(from) && isValidDateKey(to)) setChoice({ kind: 'custom', from, to });
  };
  const previousFact = (pick: (s: NonNullable<typeof prevSummary>) => number) => previous && prevSummary && { label: 'Previous period', value: money(pick(prevSummary)) };

  const cardsFor = (section: AnalyticsView): CustomCard[] => {
    switch (section) {
      case 'expense':
        return [
          {
            id: 'expense.today',
            title: 'Today’s total expense',
            content: (
              <section className="card today-card" data-testid="today-expense">
                <span className="metric__label">Today’s total expense</span>
                <span className="today-card__value">{todaySpent ? money(todaySpent.expenseMinor) : '…'}</span>
                <span className="summary__meta">{new Date(`${today}T00:00:00`).toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' })}</span>
                {todaySpent && <span className="summary__meta">{todayTop ? `Most of it on ${todayTop.label}` : 'Nothing spent yet today'}</span>}
              </section>
            ),
          },
          {
            id: 'expense.period',
            title: 'Expense for the period',
            content: (
              <section className="card summary" data-testid="period-expense">
                <span className="metric__label">Spent {periodName}</span>
                <span className="summary__value">{money(summary.expenseMinor)}</span>
                {previous && <Change value={prevSummary ? changeBasisPoints(summary.expenseMinor, prevSummary.expenseMinor) : null} goodWhenUp={false} />}
                <Facts items={[figures.dayCount !== null && figures.dayCount > 0 && { label: 'Average a day', value: money(Math.round(summary.expenseMinor / figures.dayCount)) }, previousFact((s) => s.expenseMinor)]} />
              </section>
            ),
          },
          { id: 'expense.category', title: 'Expense by category', content: <section className="card"><CategoryChart title="Expense by category" items={figures.expenseByCategory} currency={base} emptyText="No expense in this period." /></section> },
          { id: 'expense.trend', title: 'Expense trend', content: <section className="card"><LineChart title={range.bucket === 'day' ? 'Expense by day' : 'Expense by month'} series={EXPENSE} points={points} currency={base} /></section> },
          { id: 'expense.year', title: 'Last 12 months', content: <section className="card"><LineChart title="Expense, last 12 months" series={EXPENSE} points={trendPoints} currency={base} /></section> },
        ];
      case 'overview':
        return [
          {
            id: 'overview.summary',
            title: 'Summary',
            content: (
              <section className="card summary">
                <span className="metric__label">Left over {periodName}</span>
                <span className={`summary__value${summary.savingsMinor < 0 ? ' amount--expense' : ''}`}>{money(summary.savingsMinor)}</span>
                <Facts
                  items={[
                    { label: 'Income', value: money(summary.incomeMinor), tone: 'income' },
                    { label: 'Expense', value: money(summary.expenseMinor), tone: 'expense' },
                    summary.savingsRateBasisPoints !== null && { label: 'Share of income kept', value: `${summary.savingsRateBasisPoints < 0 ? '−' : ''}${formatPercent(Math.abs(summary.savingsRateBasisPoints))}` },
                  ]}
                />
              </section>
            ),
          },
          { id: 'overview.compare', title: 'Income and expense', content: <section className="card"><BarChart title="Income and expense, last 6 months" series={[INCOME, EXPENSE]} points={trendPoints.slice(-6).map((p) => ({ ...p, label: new Date(`${p.key}T00:00:00`).toLocaleDateString(undefined, { month: 'short' }) }))} currency={base} /></section> },
          {
            id: 'overview.months',
            title: 'Month by month',
            content: (
              <section className="card" aria-label="Month by month">
                <h2 className="card__title">Month by month</h2>
                <ul className="months">
                  {trendSeries
                    .map((p, index) => ({ p, change: changeBasisPoints(p.expenseMinor, trendSeries[index - 1]?.expenseMinor ?? 0) }))
                    .slice(-4)
                    .reverse()
                    .map(({ p, change }) => (
                      <li key={p.bucket} className="months__item">
                        <h3 className="months__name">{new Date(`${p.bucket}T00:00:00`).toLocaleDateString(undefined, { month: 'long', year: 'numeric' })}</h3>
                        <Facts items={[{ label: 'Income', value: money(p.incomeMinor) }, { label: 'Expense', value: money(p.expenseMinor) }, { label: 'Left over', value: money(p.savingsMinor), tone: p.savingsMinor < 0 ? 'expense' : undefined }]} />
                        {change !== null && change !== 0 && (
                          <span className={`trend metric__note metric__note--${change < 0 ? 'good' : 'bad'}`}>
                            {change > 0 ? <TrendingUp size={16} aria-hidden="true" /> : <TrendingDown size={16} aria-hidden="true" />} Spent {formatPercent(Math.abs(change))} {change > 0 ? 'more' : 'less'} than the month before
                          </span>
                        )}
                      </li>
                    ))}
                </ul>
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
              <section className="card summary">
                <span className="metric__label">Income {periodName}</span>
                <span className="summary__value amount--income">{money(summary.incomeMinor)}</span>
                {previous && <Change value={prevSummary ? changeBasisPoints(summary.incomeMinor, prevSummary.incomeMinor) : null} goodWhenUp />}
                <Facts items={[previousFact((s) => s.incomeMinor)]} />
              </section>
            ),
          },
          { id: 'income.source', title: 'Income by source', content: <BreakdownList title="Income by source" items={figures.incomeByCategory} currency={base} colorVar="--series-1" emptyText="No income in this period." /> },
          { id: 'income.year', title: 'Last 12 months', content: <section className="card"><BarChart title="Income, last 12 months" series={[INCOME]} points={trendPoints} currency={base} /></section> },
          { id: 'income.account', title: 'Income by account', content: <BreakdownList title="Income by account" items={figures.incomeByAccount} currency={base} colorVar="--series-1" emptyText="No income in this period." /> },
        ];
      case 'budgets': {
        const limited = lines.filter((line) => line.limitMinor !== null).sort((a, b) => b.usedBasisPoints - a.usedBasisPoints);
        const used = budgetTotals.allocatedMinor > 0 ? Math.round((budgetTotals.spentMinor / budgetTotals.allocatedMinor) * 10_000) : 0;
        return [
          {
            id: 'budgets.total',
            title: 'All budgets',
            content: (
              <section className="card summary">
                <h2 className="card__title">All budgets this month</h2>
                {limited.length === 0 ? (
                  <p className="chart__empty">No budgets yet.</p>
                ) : (
                  <div className="ring-hero">
                    <Ring size={136} basisPoints={used} tone={used > 10_000 ? 'over' : used >= 8000 ? 'near' : 'ok'} label={`${formatPercent(used)} of all budgets used`} />
                    <Facts items={[{ label: 'Spent', value: money(budgetTotals.spentMinor) }, { label: 'Limit', value: money(budgetTotals.allocatedMinor) }, { label: budgetTotals.remainingMinor < 0 ? 'Over by' : 'Remaining', value: money(Math.abs(budgetTotals.remainingMinor)), tone: budgetTotals.remainingMinor < 0 ? 'expense' : undefined }]} />
                  </div>
                )}
                <button type="button" className="button button--ghost button--small" onClick={() => navigate({ name: 'budgets' })}>
                  Manage budgets
                </button>
              </section>
            ),
          },
          {
            id: 'budgets.each',
            title: 'Each budget',
            content: (
              <section className="card" aria-label="Each budget">
                <h2 className="card__title">Each budget this month</h2>
                {limited.length === 0 ? (
                  <p className="chart__empty">Set a monthly limit to see how much of it you use.</p>
                ) : (
                  <ul className="ring-grid">
                    {limited.map((line) => (
                      <li key={line.category.id} className="ring-grid__item">
                        <Ring size={84} basisPoints={line.usedBasisPoints} tone={line.status} label={`${line.category.name}: ${formatPercent(line.usedBasisPoints)} used`} />
                        <span className="ring-grid__name">{line.category.name}</span>
                        <span className="ring-grid__meta">{formatMoney(line.spentMinor, line.currency)}</span>
                        <span className="ring-grid__meta">of {formatMoney(line.limitMinor ?? 0, line.currency)}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            ),
          },
        ];
      }
      case 'payments':
        return [
          {
            id: 'payments.kind',
            title: 'How you paid',
            content: (
              <section className="card" aria-label="How you paid">
                <h2 className="card__title">How you paid</h2>
                {figures.byKind.length === 0 ? <p className="chart__empty">No expense in this period.</p> : <DonutChart label="Expense by type of account" currency={base} slices={figures.byKind.map((item) => ({ ...item, colorVar: KIND_COLOR[item.key] ?? '--series-other' }))} />}
                <p className="page-subtitle">By the type of account that paid. A UPI payment from a bank account counts as {ACCOUNT_KIND_LABEL.bank}.</p>
              </section>
            ),
          },
          { id: 'payments.account', title: 'Expense by account', content: <BreakdownList title="Expense by account" items={figures.expenseByAccount} currency={base} colorVar="--series-2" emptyText="No expense in this period." /> },
        ];
      case 'savings':
        return [
          {
            id: 'savings.rate',
            title: 'Savings rate',
            content: (
              <section className="card summary">
                <h2 className="card__title">Kept {periodName}</h2>
                <div className="ring-hero">
                  {summary.savingsRateBasisPoints !== null && summary.savingsRateBasisPoints >= 0 && <Ring size={136} basisPoints={summary.savingsRateBasisPoints} label={`${formatPercent(summary.savingsRateBasisPoints)} of income kept`} />}
                  <Facts items={[{ label: 'Left over', value: money(summary.savingsMinor), tone: summary.savingsMinor < 0 ? 'expense' : undefined }, { label: 'Income', value: money(summary.incomeMinor) }, previousFact((s) => s.savingsMinor)]} />
                </div>
                {summary.savingsRateBasisPoints === null && <p className="metric__note">No income in this period, so there is no savings rate.</p>}
              </section>
            ),
          },
          {
            id: 'savings.goals',
            title: 'Goal progress',
            content: (
              <section className="group" aria-label="Goal progress">
                <h2 className="group__title">Goal progress</h2>
                {goals.length === 0 ? <p className="inline-note">No savings goals yet.</p> : <div className="goal-grid">{goals.map((goal) => <GoalCard key={goal.id} goal={goal} onOpen={() => navigate({ name: 'goal', id: goal.id })} />)}</div>}
              </section>
            ),
          },
          { id: 'savings.year', title: 'Last 12 months', content: <section className="card"><BarChart title="Left over, last 12 months" series={[SAVINGS]} points={trendPoints} currency={base} /></section> },
        ];
    }
  };

  return (
    <div className="page">
      <PillTabs tabs={VIEW_TABS} value={view} onChange={(next) => navigate({ name: 'analytics', view: next }, { replace: true })} label="Analytics section" testPrefix="view-" />
      <div className="toolbar">
        <button type="button" className="button button--ghost button--small" onClick={() => setFiltersOpen((v) => !v)} aria-expanded={filtersOpen} data-testid="analytics-filter">
          <SlidersHorizontal size={16} aria-hidden="true" /> {choice.kind === 'month' ? 'This month' : choice.kind === 'all' ? 'All time' : 'Custom range'}
          <ChevronDown size={16} aria-hidden="true" className={`chevron${filtersOpen ? ' is-open' : ''}`} />
        </button>
        {!editing && (
          <button type="button" className="link-button" onClick={() => setEditing(true)} data-testid="edit-analytics">
            <LayoutGrid size={16} aria-hidden="true" /> Edit cards
          </button>
        )}
      </div>
      <div className={`collapse${filtersOpen ? ' is-open' : ''}`} {...((filtersOpen ? {} : { inert: '' }) as object)}>
        <div className="collapse__inner">
          <section className="card form" role="group" aria-label="Period">
            <div className="chips">
              {(['month', 'all', 'custom'] as const).map((kind) => (
                <button key={kind} type="button" className={`chip${choice.kind === kind ? ' is-selected' : ''}`} aria-pressed={choice.kind === kind} onClick={() => (kind === 'custom' ? setCustom(customFrom, customTo) : setChoice({ kind }))} data-testid={`period-${kind}`}>
                  {kind === 'month' ? 'This month' : kind === 'all' ? 'All time' : 'Custom range'}
                </button>
              ))}
            </div>
            {choice.kind === 'custom' && (
              <div className="field-pair">
                <input type="date" className="field__input" aria-label="From" value={customFrom} max={customTo} onChange={(e) => setCustom(e.target.value, customTo)} />
                <input type="date" className="field__input" aria-label="To" value={customTo} min={customFrom} onChange={(e) => setCustom(customFrom, e.target.value)} />
              </div>
            )}
            <p className="page-subtitle">{rangeLabel(range)}, in {base}. Transfers and card payments are not counted.</p>
          </section>
        </div>
      </div>

      {current.error && <p className="inline-alert">{current.error}</p>}
      <SkeletonHandoff
        loading={current.loading && !current.data}
        skeleton={
          <div className="skeleton-page" role="status" aria-busy="true">
            <span className="visually-hidden">Loading charts…</span>
            <SkeletonBlock height={148} radius={20} />
            <SkeletonBlock height={188} radius={20} />
            <SkeletonBlock height={340} radius={20} />
          </div>
        }
      >
        <div className={`analytics-section ${last.current.slide}`} key={view} role="tabpanel" aria-label={VIEW_LABEL[view]}>
          {summary.missingCurrencies.length > 0 && <p className="inline-note">{summary.missingCurrencies.join(', ')} amounts are left out: no exchange rate to {base} is stored yet.</p>}
          <CustomCards screen="analytics" cards={cardsFor(view)} editing={editing} onDone={() => setEditing(false)} />
        </div>
      </SkeletonHandoff>
    </div>
  );
}
