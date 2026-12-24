import type { DateKey, SummaryRow } from '../types/finance';
import type { CurrencyCode, MinorUnits } from '../types/money';
import { weekRange } from '../utils/calendar';
import { subtractMinor } from '../utils/money';
import { monthRange } from './ledger';
import { addDays, daysBetween, shareBasisPoints, sumInCurrency } from './plans';
import type { RateQuote } from './ledger';

/**
 * Analytics over ledger_summary() rows (Phase 6). The rows only ever contain income and expense
 * transactions, so transfers, card payments, adjustments, opening balances and retried operations
 * can never be counted. Amounts keep their own currency until converted here with stored rates.
 */

export type PeriodChoice = { kind: 'day'; on: DateKey } | { kind: 'week' } | { kind: 'month' } | { kind: 'year' } | { kind: 'all' } | { kind: 'custom'; from: DateKey; to: DateKey };
export type Bucket = 'day' | 'month';

export interface PeriodRange {
  from: DateKey | null;
  to: DateKey | null;
  bucket: Bucket;
}

/** `weekStart`: 0 Sunday … 6 Saturday. */
export function periodRange(choice: PeriodChoice, today: DateKey, weekStart = 1): PeriodRange {
  if (choice.kind === 'day') return { from: choice.on, to: choice.on, bucket: 'day' };
  if (choice.kind === 'week') return { ...weekRange(today, weekStart), bucket: 'day' };
  if (choice.kind === 'year') return { from: `${today.slice(0, 4)}-01-01`, to: `${today.slice(0, 4)}-12-31`, bucket: 'month' };
  if (choice.kind === 'month') {
    const month = monthRange(today);
    return { from: month.from, to: month.to, bucket: 'day' };
  }
  if (choice.kind === 'all') return { from: null, to: null, bucket: 'month' };
  const [from, to] = choice.from <= choice.to ? [choice.from, choice.to] : [choice.to, choice.from];
  return { from, to, bucket: daysBetween(from, to) <= 62 ? 'day' : 'month' };
}

/** The period of the same length just before (for "vs previous period"); none for all time. */
export function previousRange(range: PeriodRange): PeriodRange | null {
  if (!range.from || !range.to) return null;
  const [year, month, day] = range.from.split('-').map(Number) as [number, number, number];
  if (range.from.slice(4) === '-01-01' && range.to === `${year}-12-31`) return { from: `${year - 1}-01-01`, to: `${year - 1}-12-31`, bucket: range.bucket };
  const wholeMonth = day === 1 && range.to === monthRange(range.from).to;
  if (wholeMonth) {
    const previous = monthRange(`${month === 1 ? year - 1 : year}-${String(month === 1 ? 12 : month - 1).padStart(2, '0')}-01`);
    return { from: previous.from, to: previous.to, bucket: range.bucket };
  }
  const length = daysBetween(range.from, range.to) + 1;
  return { from: addDays(range.from, -length), to: addDays(range.from, -1), bucket: range.bucket };
}

export interface PeriodSummary {
  currency: CurrencyCode;
  incomeMinor: MinorUnits;
  expenseMinor: MinorUnits;
  savingsMinor: MinorUnits;
  /** Savings ÷ income in basis points (negative when spending exceeded income); null without income. */
  savingsRateBasisPoints: number | null;
  missingCurrencies: CurrencyCode[];
  hasData: boolean;
}

export function summarize(rows: readonly SummaryRow[], base: CurrencyCode, rates: readonly RateQuote[]): PeriodSummary {
  const income = sumInCurrency(rows.filter((r) => r.kind === 'income'), base, rates);
  const expense = sumInCurrency(rows.filter((r) => r.kind === 'expense'), base, rates);
  const savingsMinor = subtractMinor(income.totalMinor, expense.totalMinor);
  const rate =
    income.totalMinor > 0
      ? savingsMinor >= 0
        ? shareBasisPoints(savingsMinor, income.totalMinor)
        : -shareBasisPoints(-savingsMinor, income.totalMinor)
      : null;
  return {
    currency: base,
    incomeMinor: income.totalMinor,
    expenseMinor: expense.totalMinor,
    savingsMinor,
    savingsRateBasisPoints: rate,
    missingCurrencies: [...new Set([...income.missingCurrencies, ...expense.missingCurrencies])].sort(),
    hasData: rows.length > 0,
  };
}

export interface SeriesPoint {
  bucket: DateKey;
  incomeMinor: MinorUnits;
  expenseMinor: MinorUnits;
  savingsMinor: MinorUnits;
}

function nextBucket(day: DateKey, bucket: Bucket): DateKey {
  if (bucket === 'day') return addDays(day, 1);
  const [year, month] = day.split('-').map(Number) as [number, number];
  return month === 12 ? `${year + 1}-01-01` : `${year}-${String(month + 1).padStart(2, '0')}-01`;
}

function bucketOf(day: DateKey, bucket: Bucket): DateKey {
  return bucket === 'day' ? day : `${day.slice(0, 7)}-01`;
}

/** One point per day or month across the range (empty buckets included, so gaps read as zero). */
export function timeSeries(rows: readonly SummaryRow[], range: PeriodRange, base: CurrencyCode, rates: readonly RateQuote[], today: DateKey): SeriesPoint[] {
  const keys = rows.map((row) => bucketOf(row.bucket, range.bucket)).sort();
  const first = range.from ? bucketOf(range.from, range.bucket) : keys[0];
  const lastCandidate = range.to ? bucketOf(range.to, range.bucket) : keys[keys.length - 1];
  if (!first || !lastCandidate) return [];
  // This month's chart stops at today rather than showing empty future days.
  const last = range.bucket === 'day' && range.to && range.to > today && (!range.from || range.from <= today) ? today : lastCandidate;
  const points: SeriesPoint[] = [];
  for (let key = first, guard = 0; key <= last && guard < 2000; key = nextBucket(key, range.bucket), guard += 1) {
    const inBucket = rows.filter((row) => bucketOf(row.bucket, range.bucket) === key);
    const income = sumInCurrency(inBucket.filter((r) => r.kind === 'income'), base, rates).totalMinor;
    const expense = sumInCurrency(inBucket.filter((r) => r.kind === 'expense'), base, rates).totalMinor;
    points.push({ bucket: key, incomeMinor: income, expenseMinor: expense, savingsMinor: subtractMinor(income, expense) });
  }
  return points;
}

export interface BreakdownItem {
  key: string;
  label: string;
  icon: string | null;
  totalMinor: MinorUnits;
  shareBasisPoints: number;
}

/** Totals of one kind grouped by category or account, largest first, with each one's share. */
export function breakdown(
  rows: readonly SummaryRow[],
  kind: 'income' | 'expense',
  by: 'category' | 'account',
  base: CurrencyCode,
  rates: readonly RateQuote[],
): BreakdownItem[] {
  const groups = new Map<string, { label: string; icon: string | null; rows: SummaryRow[] }>();
  for (const row of rows) {
    if (row.kind !== kind) continue;
    const key = by === 'category' ? (row.categoryId ?? 'none') : row.accountId;
    const label = by === 'category' ? (row.categoryName ?? 'Uncategorised') : row.accountName;
    const group = groups.get(key) ?? { label, icon: by === 'category' ? row.categoryIcon : null, rows: [] };
    group.rows.push(row);
    groups.set(key, group);
  }
  const items = [...groups.entries()].map(([key, group]) => ({ key, label: group.label, icon: group.icon, totalMinor: sumInCurrency(group.rows, base, rates).totalMinor }));
  const whole = items.reduce((sum, item) => sum + item.totalMinor, 0);
  return items
    .filter((item) => item.totalMinor > 0)
    .map((item) => ({ ...item, shareBasisPoints: shareBasisPoints(item.totalMinor, whole) }))
    .sort((a, b) => b.totalMinor - a.totalMinor || a.label.localeCompare(b.label));
}

/** Change from the previous period in basis points; null when there is nothing to compare with. */
export function changeBasisPoints(current: MinorUnits, previous: MinorUnits): number | null {
  if (previous <= 0) return null;
  const diff = subtractMinor(current, previous);
  return diff >= 0 ? shareBasisPoints(diff, previous) : -shareBasisPoints(-diff, previous);
}

/** The largest `limit` items, with everything smaller added up as "Other", for charts that can't show many. */
export function topSlices(items: readonly BreakdownItem[], limit: number): BreakdownItem[] {
  if (items.length <= limit + 1) return [...items];
  const rest = items.slice(limit);
  const total = rest.reduce((sum, item) => sum + item.totalMinor, 0);
  const whole = items.reduce((sum, item) => sum + item.totalMinor, 0);
  return [...items.slice(0, limit), { key: 'other', label: `Other (${rest.length})`, icon: null, totalMinor: total, shareBasisPoints: shareBasisPoints(total, whole) }];
}

/** Rows of one day out of day-bucketed rows. */
export function rowsOfDay(rows: readonly SummaryRow[], day: DateKey): SummaryRow[] {
  return rows.filter((row) => row.bucket === day);
}
