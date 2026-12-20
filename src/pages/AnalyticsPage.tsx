import { useMemo, useState } from 'react';
import { BarChart, type ChartPoint, type ChartSeries } from '../components/charts/BarChart';
import { BreakdownList } from '../components/charts/BreakdownList';
import { GoalCard } from '../components/finance/GoalCard';
import { SkeletonBlock } from '../components/ui/Skeleton';
import { breakdown, changeBasisPoints, periodRange, previousRange, summarize, timeSeries, type PeriodChoice, type PeriodRange, type SeriesPoint } from '../domain/analytics';
import { addDays, formatPercent } from '../domain/plans';
import { isValidDateKey, monthRange, todayKey } from '../domain/ledger';
import { useCloudQuery } from '../hooks/useCloudQuery';
import { ledgerSummary } from '../services/cloud/planService';
import { useFinance } from '../store/financeStore';
import type { AnalyticsView } from '../types/routes';
import type { SummaryRow } from '../types/finance';
import { formatMoney } from '../utils/money';
import type { PageProps } from './pageProps';

const VIEWS: { value: AnalyticsView; label: string }[] = [
  { value: 'overview', label: 'Overview' },
  { value: 'income', label: 'Income' },
  { value: 'expense', label: 'Expense' },
  { value: 'savings', label: 'Savings' },
];

const INCOME: ChartSeries = { key: 'income', label: 'Income', colorVar: '--series-1' };
const EXPENSE: ChartSeries = { key: 'expense', label: 'Expense', colorVar: '--series-2' };
const SAVINGS: ChartSeries = { key: 'savings', label: 'Savings', colorVar: '--series-3' };

function toPoints(series: SeriesPoint[], bucket: 'day' | 'month'): ChartPoint[] {
  const every = Math.max(1, Math.ceil(series.length / 8));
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
  const up = value > 0;
  const good = value === 0 ? null : up === goodWhenUp;
  return (
    <span className={`metric__note${good === null ? '' : good ? ' metric__note--good' : ' metric__note--bad'}`}>
      {up ? '▲' : value < 0 ? '▼' : '■'} {formatPercent(Math.abs(value))} vs previous period
    </span>
  );
}

/**
 * Analytics: income vs expense, income, expense and savings views over This Month, All Time or a
 * custom range. Built only from income and expense rows, so transfers and card payments never count.
 */
export function AnalyticsPage({ view, navigate }: PageProps & { view: AnalyticsView }) {
  const base = useFinance((s) => s.profile?.baseCurrency ?? 'INR');
  const rates = useFinance((s) => s.rates);
  const goals = useFinance((s) => s.goals);
  const today = todayKey();
  const [choice, setChoice] = useState<PeriodChoice>({ kind: 'month' });
  const [customFrom, setCustomFrom] = useState(monthRange(today).from);
  const [customTo, setCustomTo] = useState(today);
  const range = useMemo(() => periodRange(choice, today), [choice, today]);
  const previous = useMemo(() => previousRange(range), [range]);
  const trendRange: PeriodRange = useMemo(() => ({ from: `${addDays(monthRange(today).from, -335).slice(0, 7)}-01`, to: monthRange(today).to, bucket: 'month' }), [today]);

  const current = useCloudQuery(`${range.from}|${range.to}|${range.bucket}`, () => ledgerSummary(range.from, range.to, range.bucket));
  const before = useCloudQuery(previous ? `${previous.from}|${previous.to}` : null, () => (previous ? ledgerSummary(previous.from, previous.to, 'month') : Promise.resolve<SummaryRow[]>([])));
  const trend = useCloudQuery(`trend|${trendRange.from}`, () => ledgerSummary(trendRange.from, trendRange.to, 'month'));

  const rows = current.data ?? [];
  const summary = summarize(rows, base, rates.quotes);
  const prevSummary = before.data ? summarize(before.data, base, rates.quotes) : null;
  const points = toPoints(timeSeries(rows, range, base, rates.quotes, today), range.bucket);
  const trendPoints = toPoints(timeSeries(trend.data ?? [], trendRange, base, rates.quotes, today), 'month');
  const loading = current.loading;
  const money = (v: number) => formatMoney(v, base);

  const setView = (next: AnalyticsView) => navigate({ name: 'analytics', view: next }, { replace: true });
  const applyCustom = () => {
    if (isValidDateKey(customFrom) && isValidDateKey(customTo)) setChoice({ kind: 'custom', from: customFrom, to: customTo });
  };

  const tiles = (
    <div className="stat-grid" data-testid="analytics-tiles">
      {(view === 'overview' || view === 'income') && (
        <div className="card metric">
          <span className="metric__label">Income</span>
          <span className="metric__value amount--income">{money(summary.incomeMinor)}</span>
          {view === 'income' && <Change value={prevSummary ? changeBasisPoints(summary.incomeMinor, prevSummary.incomeMinor) : null} goodWhenUp />}
        </div>
      )}
      {(view === 'overview' || view === 'expense') && (
        <div className="card metric">
          <span className="metric__label">Expense</span>
          <span className="metric__value amount--expense">{money(summary.expenseMinor)}</span>
          {view === 'expense' && <Change value={prevSummary ? changeBasisPoints(summary.expenseMinor, prevSummary.expenseMinor) : null} goodWhenUp={false} />}
        </div>
      )}
      {(view === 'overview' || view === 'savings') && (
        <div className="card metric">
          <span className="metric__label">Savings</span>
          <span className={`metric__value${summary.savingsMinor < 0 ? ' amount--expense' : ''}`}>{money(summary.savingsMinor)}</span>
          <span className="metric__note">Income minus expense</span>
        </div>
      )}
      {(view === 'overview' || view === 'savings') && (
        <div className="card metric">
          <span className="metric__label">Savings rate</span>
          <span className="metric__value">{summary.savingsRateBasisPoints === null ? '—' : `${summary.savingsRateBasisPoints < 0 ? '−' : ''}${formatPercent(Math.abs(summary.savingsRateBasisPoints))}`}</span>
          <span className="metric__note">{summary.savingsRateBasisPoints === null ? 'No income in this period' : 'Of income kept'}</span>
        </div>
      )}
    </div>
  );

  const comparison = (kind: 'income' | 'expense' | 'savings') => {
    if (!previous) return null;
    const pick = (s: ReturnType<typeof summarize>) => (kind === 'income' ? s.incomeMinor : kind === 'expense' ? s.expenseMinor : s.savingsMinor);
    return (
      <section className="card">
        <h2 className="card__title">Compared with the previous period</h2>
        <dl className="tx-detail__list">
          <div className="tx-detail__row">
            <dt>This period</dt>
            <dd>{money(pick(summary))}</dd>
          </div>
          <div className="tx-detail__row">
            <dt>{rangeLabel(previous)}</dt>
            <dd>{prevSummary ? money(pick(prevSummary)) : '…'}</dd>
          </div>
        </dl>
      </section>
    );
  };

  return (
    <div className="page">
      <div className="segmented" role="tablist" aria-label="Analytics view">
        {VIEWS.map((v) => (
          <button key={v.value} type="button" role="tab" aria-selected={view === v.value} className={`segmented__option${view === v.value ? ' is-active' : ''}`} onClick={() => setView(v.value)} data-testid={`view-${v.value}`}>
            {v.label}
          </button>
        ))}
      </div>
      <div className="analytics-filters" role="group" aria-label="Period">
        <div className="chips">
          {(['month', 'all', 'custom'] as const).map((kind) => (
            <button
              key={kind}
              type="button"
              className={`chip${choice.kind === kind ? ' is-selected' : ''}`}
              aria-pressed={choice.kind === kind}
              onClick={() => (kind === 'custom' ? applyCustom() : setChoice({ kind }))}
              data-testid={`period-${kind}`}
            >
              {kind === 'month' ? 'This month' : kind === 'all' ? 'All time' : 'Custom range'}
            </button>
          ))}
        </div>
        {choice.kind === 'custom' && (
          <div className="field-pair">
            <input type="date" className="field__input" aria-label="From" value={customFrom} max={customTo} onChange={(e) => (setCustomFrom(e.target.value), isValidDateKey(e.target.value) && setChoice({ kind: 'custom', from: e.target.value, to: customTo }))} />
            <input type="date" className="field__input" aria-label="To" value={customTo} min={customFrom} onChange={(e) => (setCustomTo(e.target.value), isValidDateKey(e.target.value) && setChoice({ kind: 'custom', from: customFrom, to: e.target.value }))} />
          </div>
        )}
        <p className="filters__note">
          {rangeLabel(range)} · in {base} · transfers and card payments are not counted
        </p>
      </div>

      {current.error && <p className="inline-alert">{current.error}</p>}
      {loading ? (
        <div className="skeleton-page" role="status" aria-busy="true">
          <span className="visually-hidden">Loading charts…</span>
          <SkeletonBlock height={84} />
          <SkeletonBlock height={220} />
        </div>
      ) : (
        <div className="analytics" key={view}>
          {tiles}
          {summary.missingCurrencies.length > 0 && <p className="inline-note">{summary.missingCurrencies.join(', ')} amounts are left out: no exchange rate to {base} is stored yet.</p>}

          {view === 'overview' && (
            <>
              <section className="card">
                <BarChart title="Income vs expense" series={[INCOME, EXPENSE]} points={points} currency={base} />
              </section>
              <section className="card">
                <BarChart title="Savings" series={[SAVINGS]} points={points} currency={base} />
              </section>
              <section className="card">
                <BarChart title="Last 12 months" series={[INCOME, EXPENSE]} points={trendPoints} currency={base} />
              </section>
            </>
          )}

          {(view === 'income' || view === 'expense') && (
            <>
              <section className="card">
                <BarChart title={view === 'income' ? 'Income' : 'Expense'} series={[view === 'income' ? INCOME : EXPENSE]} points={points} currency={base} />
              </section>
              <BreakdownList title="By category" items={breakdown(rows, view, 'category', base, rates.quotes)} currency={base} colorVar={view === 'income' ? '--series-1' : '--series-2'} emptyText={`No ${view} in this period.`} />
              <BreakdownList title="By account" items={breakdown(rows, view, 'account', base, rates.quotes)} currency={base} colorVar={view === 'income' ? '--series-1' : '--series-2'} emptyText={`No ${view} in this period.`} />
              <section className="card">
                <BarChart title="Monthly trend (12 months)" series={[view === 'income' ? INCOME : EXPENSE]} points={trendPoints} currency={base} />
              </section>
              {comparison(view)}
            </>
          )}

          {view === 'savings' && (
            <>
              <section className="card">
                <BarChart title="Savings over the period" series={[SAVINGS]} points={points} currency={base} />
              </section>
              <section className="card">
                <BarChart title="Monthly savings (12 months)" series={[SAVINGS]} points={trendPoints} currency={base} />
              </section>
              {comparison('savings')}
              <section className="card">
                <h2 className="card__title">Goal progress</h2>
                {goals.length === 0 ? (
                  <p className="chart__empty">No savings goals yet.</p>
                ) : (
                  <div className="goal-grid">
                    {goals.map((goal) => (
                      <GoalCard key={goal.id} goal={goal} onOpen={() => navigate({ name: 'goal', id: goal.id })} />
                    ))}
                  </div>
                )}
              </section>
            </>
          )}
        </div>
      )}
    </div>
  );
}
