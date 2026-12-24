import type { DateKey, TransactionKind } from '../types/finance';
import type { CurrencyCode, MinorUnits } from '../types/money';
import { weekRange } from '../utils/calendar';
import type { BreakdownItem } from './analytics';
import type { RateQuote } from './ledger';
import { addDays, shareBasisPoints, sumInCurrency } from './plans';

/** The custom report as a chart: what each type of chart asks for, and its values from what the database counted. */
export const REPORT_TYPES = ['table', 'bar', 'line', 'pie'] as const;
export type ReportType = (typeof REPORT_TYPES)[number];

export const TIMES = ['day', 'week', 'month', 'year'] as const;
export const GROUPS = ['category', 'subcategory', 'description', 'account', 'method', 'type'] as const;
type Time = (typeof TIMES)[number];
export type GroupAxis = (typeof GROUPS)[number];
export type Axis = Time | GroupAxis;
/** `both`: income and expense side by side. Transfers are never money in or out, so only a count has them. */
export type Measure = 'expense' | 'income' | 'both' | 'count';

export interface ReportShape {
  type: ReportType;
  /** The x axis, or what a pie is split by. */
  x: Axis;
  y: Measure;
}
export const FIRST_SHAPE: ReportShape = { type: 'table', x: 'month', y: 'expense' };

export const isTime = (axis: Axis): axis is Time => (TIMES as readonly string[]).includes(axis);

/** A pie has shares, not a course of time. */
export function axesFor(type: ReportType, withSubcategories: boolean): Axis[] {
  const groups = GROUPS.filter((group) => group !== 'subcategory' || withSubcategories);
  return type === 'pie' ? groups : [...TIMES, ...groups];
}

/** Side by side works over time. Split by type, an amount of one type would be a single bar. */
export function measuresFor(x: Axis): Measure[] {
  if (x === 'type') return ['count'];
  return isTime(x) ? ['expense', 'income', 'both', 'count'] : ['expense', 'income', 'count'];
}

/** The shape with a choice changed, and the others kept where they still make sense. */
export function reshape(shape: ReportShape, change: Partial<ReportShape>, withSubcategories: boolean): ReportShape {
  const next = { ...shape, ...change };
  const axes = axesFor(next.type, withSubcategories);
  if (!axes.includes(next.x)) next.x = next.type === 'pie' ? 'category' : 'month';
  const measures = measuresFor(next.x);
  if (!measures.includes(next.y)) next.y = measures[0]!;
  return next;
}

/** How many transactions, and how much, of one type and currency. */
export interface ReportRow {
  /** A day, or the id of what it belongs to. Null for none. */
  key: string | null;
  label: string | null;
  icon: string | null;
  kind: TransactionKind;
  currency: CurrencyCode;
  count: number;
  totalMinor: MinorUnits;
  /** Only with descriptions: the subcategory it is in. */
  subcategoryId?: string | null;
  subcategoryName?: string | null;
}

export type Values = Record<'expense' | 'income' | 'count', number>;
export type ReportChart =
  | { ok: true; missingCurrencies: CurrencyCode[]; points: { key: DateKey; values: Values }[]; items: null }
  | { ok: true; missingCurrencies: CurrencyCode[]; points: null; items: BreakdownItem[] }
  | { ok: false };

/** More than this can't be told apart on a phone. */
const MOST = { bar: 62, line: 366 };

function startOf(day: DateKey, time: Time, weekStart: number): DateKey {
  if (time === 'week') return weekRange(day, weekStart).from;
  return time === 'day' ? day : time === 'month' ? `${day.slice(0, 7)}-01` : `${day.slice(0, 4)}-01-01`;
}

function following(day: DateKey, time: Time): DateKey {
  const [year, month] = day.split('-').map(Number) as [number, number];
  if (time === 'day' || time === 'week') return addDays(day, time === 'day' ? 1 : 7);
  if (time === 'year' || month === 12) return `${String(year + 1).padStart(4, '0')}-01-01`;
  return `${String(year).padStart(4, '0')}-${String(month + 1).padStart(2, '0')}-01`;
}

/** The last day of the week, month or year that starts on `day`. */
export const endOf = (day: DateKey, time: Time): DateKey => addDays(following(day, time), -1);

const METHODS: Record<string, string> = { upi: 'Bank', credit_card: 'Credit Card', cash: 'Cash' };
export const TYPE_NAMES: Record<TransactionKind, string> = { expense: 'Expense', income: 'Income', transfer: 'Transfer', card_payment: 'Card payment', adjustment: 'Adjustment', opening_balance: 'Opening balance' };
const NONE: Partial<Record<Axis, string>> = { subcategory: 'No subcategory', category: 'No category', method: 'No payment method', description: 'No description' };
/** The one that belongs to none. A description may be the word "none" itself. */
const noneOf = (axis: Axis): string => (axis === 'description' ? '' : 'none');
/** Whether a bar or slice stands for one thing that can be asked for, not for none of them or the rest together. */
export const canOpen = (key: string): boolean => key !== '' && key !== 'none' && key !== 'other';

/** Not ok: too many days for one chart. Times without anything in between read as zero. */
export function buildChart(rows: readonly ReportRow[], shape: ReportShape, base: CurrencyCode, rates: readonly RateQuote[], weekStart: number): ReportChart {
  const { type, x, y } = shape;
  const wanted = y === 'count' ? rows : rows.filter((row) => (y === 'both' ? row.kind === 'income' || row.kind === 'expense' : row.kind === y));
  const missing = new Set<CurrencyCode>();
  const groups = new Map<string, ReportRow[]>();
  for (const row of wanted) {
    const key = isTime(x) ? startOf(row.key ?? '', x, weekStart) : (row.key ?? noneOf(x));
    const group = groups.get(key);
    if (group) group.push(row);
    else groups.set(key, [row]);
  }
  const sum = (group: readonly ReportRow[], kind: 'income' | 'expense') => {
    const { totalMinor, missingCurrencies } = sumInCurrency(group.filter((row) => row.kind === kind), base, rates);
    if (y !== 'count') missingCurrencies.forEach((each) => missing.add(each));
    return totalMinor;
  };
  const valuesOf = (group: readonly ReportRow[]): Values => ({ expense: sum(group, 'expense'), income: sum(group, 'income'), count: group.reduce((all, row) => all + row.count, 0) });

  if (isTime(x)) {
    const keys = [...groups.keys()].sort();
    const points: { key: DateKey; values: Values }[] = [];
    const last = keys[keys.length - 1];
    for (let key = keys[0]; key && last && key <= last; key = following(key, x)) {
      if (points.length === (type === 'line' ? MOST.line : MOST.bar)) return { ok: false };
      points.push({ key, values: valuesOf(groups.get(key) ?? []) });
    }
    return { ok: true, missingCurrencies: [...missing].sort(), points, items: null };
  }
  const measure = y === 'both' ? 'expense' : y;
  const items = [...groups].map(([key, group]) => {
    const [first] = group;
    const label = key === noneOf(x) ? NONE[x] : x === 'method' ? METHODS[key] : x === 'type' ? TYPE_NAMES[key as TransactionKind] : first?.label;
    return { key, label: label ?? 'Unknown', icon: first?.icon ?? null, totalMinor: valuesOf(group)[measure] };
  });
  const whole = items.reduce((all, item) => all + item.totalMinor, 0);
  return {
    ok: true,
    missingCurrencies: [...missing].sort(),
    points: null,
    items: items
      .filter((item) => item.totalMinor > 0)
      .map((item) => ({ ...item, shareBasisPoints: shareBasisPoints(item.totalMinor, whole) }))
      .sort((a, b) => b.totalMinor - a.totalMinor || a.label.localeCompare(b.label)),
  };
}
