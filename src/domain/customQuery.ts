import type { DateKey, PaymentMethod, TransactionKind } from '../types/finance';
import type { CurrencyCode } from '../types/money';
import { parseAmount, toDecimalString } from '../utils/money';
import type { TypeFilter } from './transactionQuery';

/** The custom report: conditions put together one at a time, like a query. */
export const FILTER_KINDS = ['amount', 'category', 'subcategory', 'description', 'date', 'time', 'account', 'type', 'method'] as const;
export type FilterKind = (typeof FILTER_KINDS)[number];

/**
 * One condition. An amount, date or time is one `exact` value (in `from`), or a range, of which one side may
 * stay empty. The others take any of the chosen `values`.
 */
export interface Condition {
  id: string;
  kind: FilterKind;
  values: string[];
  exact: boolean;
  from: string;
  to: string;
}

export const COLUMNS = ['date', 'description', 'amount', 'category', 'subcategory', 'account', 'type', 'method', 'time'] as const;
export type Column = (typeof COLUMNS)[number];
export interface Sort {
  column: Column;
  descending: boolean;
}
export const FIRST_SORT: Sort = { column: 'date', descending: true };
export const TABLE_PAGE = 50;

export const isRange = (kind: FilterKind): boolean => kind === 'amount' || kind === 'date' || kind === 'time';

export const newCondition = (id: string, kind: FilterKind): Condition => ({ id, kind, values: [], exact: false, from: '', to: '' });

/** What can still be added: a list takes all its choices in one condition, a range can be joined by another. */
export function openKinds(conditions: readonly Condition[], withSubcategory: boolean): FilterKind[] {
  return FILTER_KINDS.filter((kind) => (isRange(kind) || !conditions.some((each) => each.kind === kind)) && (kind !== 'subcategory' || withSubcategory));
}

/** Tapping a header turns the order round. Another column starts from its natural end: newest and largest first, words from A. */
export function nextSort(sort: Sort, column: Column): Sort {
  if (sort.column === column) return { column, descending: !sort.descending };
  return { column, descending: column === 'date' || column === 'amount' };
}

/** Added after the others of its kind, so what is joined by "or" stands together. */
export function withCondition(conditions: readonly Condition[], added: Condition): Condition[] {
  const last = conditions.map((each) => each.kind).lastIndexOf(added.kind);
  return last < 0 ? [...conditions, added] : [...conditions.slice(0, last + 1), added, ...conditions.slice(last + 1)];
}

/** A filter added, or taken away with its place in the list, so it can be undone without losing what was filled in since. */
export type FilterStep = { added: string } | { removed: { condition: Condition; at: number }[] };

/** What changed from one list to the next. Null when only what is inside the filters did. */
export function stepBetween(before: readonly Condition[], after: readonly Condition[]): FilterStep | null {
  const added = after.find((each) => !before.some((old) => old.id === each.id));
  if (added) return { added: added.id };
  const removed = before.map((condition, at) => ({ condition, at })).filter(({ condition }) => !after.some((each) => each.id === condition.id));
  return removed.length > 0 ? { removed } : null;
}

export function undoStep(conditions: readonly Condition[], step: FilterStep): Condition[] {
  if ('added' in step) return conditions.filter((each) => each.id !== step.added);
  const next = [...conditions];
  for (const { condition, at } of step.removed) next.splice(Math.min(at, next.length), 0, condition);
  return next;
}

/** Subcategories are asked for only of the chosen categories: without its category, a chosen one goes. */
export function withoutStrays(conditions: readonly Condition[], subcategories: readonly { id: string; categoryId: string }[]): Condition[] {
  const chosen = new Set(conditions.filter((each) => each.kind === 'category').flatMap((each) => each.values));
  const open = new Set(subcategories.filter((each) => chosen.has(each.categoryId)).map((each) => each.id));
  return conditions.flatMap((each) => (each.kind !== 'subcategory' ? [each] : open.size === 0 ? [] : [{ ...each, values: each.values.filter((id) => open.has(id)) }]));
}

type Range = { from: string | null; to: string | null };
export type SearchFilters = Partial<{ category: string[]; subcategory: string[]; description: string[]; account: string[]; type: TransactionKind[]; method: PaymentMethod[]; amount: Range[]; date: { from: DateKey | null; to: DateKey | null }[]; time: Range[] }>;

/** The same filters for a part of the time only. The part has something in it, so at least one of the dates given reaches into it. */
export function within(filters: SearchFilters, from: DateKey, to: DateKey): SearchFilters {
  const later = (a: DateKey | null, b: DateKey) => (a && a > b ? a : b);
  const earlier = (a: DateKey | null, b: DateKey) => (a && a < b ? a : b);
  const dates = (filters.date ?? [{ from: null, to: null }]).map((each) => ({ from: later(each.from, from), to: earlier(each.to, to) }));
  return { ...filters, date: dates.filter((each) => each.from <= each.to) };
}

const KINDS: Record<Exclude<TypeFilter, 'all'>, TransactionKind[]> = { income: ['income'], expense: ['expense'], transfer: ['transfer', 'card_payment'] };

/** A start moved past the end leaves the end to be chosen again. The calendar offers no end before the start. */
export function settled(condition: Condition): Condition {
  const { kind, exact, from, to } = condition;
  return kind === 'date' && !exact && from && to && from > to ? { ...condition, to: '' } : condition;
}

/** Amounts are typed, so a largest below the smallest can only be pointed out. */
export function isTurned({ kind, exact, from, to }: Condition, currency: CurrencyCode): boolean {
  if (kind !== 'amount' || exact || !from.trim() || !to.trim()) return false;
  const [low, high] = [from, to].map((text) => parseAmount(text, currency, { allowZero: true }));
  return low?.ok === true && high?.ok === true && low.amountMinor > high.amountMinor;
}

/** From late to early goes past midnight, which is a time like any other. */
export const crossesMidnight = ({ kind, exact, from, to }: Condition): boolean => kind === 'time' && !exact && from !== '' && to !== '' && from > to;

/** What the database is asked for, or the conditions that aren't filled in or can't be. */
export function buildFilters(conditions: readonly Condition[], currency: CurrencyCode): { ok: true; filters: SearchFilters } | { ok: false; incomplete: string[] } {
  const filters: Record<string, unknown[]> = {};
  const incomplete: string[] = [];
  for (const condition of conditions) {
    const { id, kind, values, exact, from, to: end } = condition;
    const to = exact ? from : end;
    let parts: unknown[] | null = null;
    if (!isRange(kind)) {
      if (values.length > 0) parts = kind === 'type' ? values.flatMap((value) => KINDS[value as keyof typeof KINDS]) : values;
    } else if (from.trim() || to.trim()) {
      let ends: (string | null)[] | null = [from.trim() || null, to.trim() || null];
      if (kind === 'amount') {
        const minor = ends.map((text) => (text === null ? null : parseAmount(text, currency, { allowZero: true })));
        if (isTurned(condition, currency) || minor.some((each) => each && !each.ok)) ends = null;
        else ends = minor.map((each) => (each?.ok ? toDecimalString(each.amountMinor, currency) : null));
      } else if (kind === 'date' && ends[0] && ends[1] && ends[0] > ends[1]) ends = null;
      if (ends) parts = [{ from: ends[0], to: ends[1] }];
    }
    if (parts) (filters[kind] ??= []).push(...parts);
    else incomplete.push(id);
  }
  return incomplete.length > 0 ? { ok: false, incomplete } : { ok: true, filters: filters as SearchFilters };
}
