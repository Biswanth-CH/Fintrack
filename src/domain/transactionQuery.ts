import type { DateKey, TransactionKind } from '../types/finance';

/** History filters as the Transactions screen holds them. */
export type TypeFilter = 'all' | 'income' | 'expense' | 'transfer';
export type SortOrder = 'newest' | 'oldest' | 'amount_desc' | 'amount_asc';

/** They say what a balance is, not what moved it: deleting one only takes it off the lists. */
export type BalanceRecordKind = 'adjustment' | 'opening_balance';
export const isBalanceRecord = (item: { kind: TransactionKind }): boolean => item.kind === 'adjustment' || item.kind === 'opening_balance';

export interface TransactionFilters {
  search: string;
  type: TypeFilter;
  categoryId: string | null;
  /** Of that category; ignored without one. */
  subcategoryId: string | null;
  from: DateKey | null;
  to: DateKey | null;
  sort: SortOrder;
  /** Records of a balance left out of the list. */
  without?: readonly BalanceRecordKind[];
  /** Nothing but these. */
  only?: BalanceRecordKind;
}

export const DEFAULT_FILTERS: TransactionFilters = { search: '', type: 'all', categoryId: null, subcategoryId: null, from: null, to: null, sort: 'newest' };
export const PAGE_SIZE = 20;

export const SORT_LABELS: Record<SortOrder, string> = {
  newest: 'Newest first',
  oldest: 'Oldest first',
  amount_desc: 'Amount: high to low',
  amount_asc: 'Amount: low to high',
};

export interface ListQueryPlan {
  /** Lower-cased term for a contains-match on the view's search_text, or null. */
  search: string | null;
  kinds: TransactionKind[] | null;
  categoryId: string | null;
  subcategoryId: string | null;
  from: DateKey | null;
  to: DateKey | null;
  order: { column: 'occurred_on' | 'created_at' | 'abs_amount_minor' | 'id'; ascending: boolean }[];
  /** Inclusive row range for this page. */
  range: [number, number];
}

/**
 * Makes typed text safe for a PostgREST `ilike` filter: wildcards and filter syntax characters
 * are removed (they could otherwise widen the match), whitespace collapsed, length capped.
 */
export function sanitizeSearch(input: string): string {
  return input
    .toLowerCase()
    .replace(/[%_*\\(),."':]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 60);
}

const ALL_KINDS: TransactionKind[] = ['income', 'expense', 'transfer', 'card_payment', 'adjustment', 'opening_balance'];

/** The kinds a person has hidden from the lists. Nothing when none are, so the filters stay as they were. */
export function hiddenRecords({ hideAdjustments, hideOpeningBalances }: { hideAdjustments: boolean; hideOpeningBalances: boolean }): Pick<TransactionFilters, 'without'> {
  const without: BalanceRecordKind[] = [...(hideAdjustments ? (['adjustment'] as const) : []), ...(hideOpeningBalances ? (['opening_balance'] as const) : [])];
  return without.length > 0 ? { without } : {};
}

/** Pure translation of the filters into the query the service runs (unit-tested). */
export function planListQuery(filters: TransactionFilters, page: number): ListQueryPlan {
  const search = sanitizeSearch(filters.search);
  const kinds: TransactionKind[] | null =
    filters.only ? [filters.only] : filters.type === 'all' ? (filters.without ? ALL_KINDS.filter((kind) => !filters.without?.some((each) => each === kind)) : null) : filters.type === 'transfer' ? ['transfer', 'card_payment'] : [filters.type];
  let from = filters.from;
  let to = filters.to;
  if (from && to && from > to) [from, to] = [to, from];
  const tieBreak = { column: 'id' as const, ascending: true };
  const order: ListQueryPlan['order'] =
    filters.sort === 'newest'
      ? [{ column: 'occurred_on', ascending: false }, { column: 'created_at', ascending: false }, tieBreak]
      : filters.sort === 'oldest'
        ? [{ column: 'occurred_on', ascending: true }, { column: 'created_at', ascending: true }, tieBreak]
        : [{ column: 'abs_amount_minor', ascending: filters.sort === 'amount_asc' }, { column: 'occurred_on', ascending: false }, tieBreak];
  const categoryId = filters.type === 'transfer' ? null : filters.categoryId;
  const start = Math.max(0, Math.floor(page)) * PAGE_SIZE;
  return {
    search: search || null,
    kinds,
    categoryId,
    subcategoryId: categoryId ? filters.subcategoryId : null,
    from,
    to,
    order,
    range: [start, start + PAGE_SIZE - 1],
  };
}

export function hasActiveFilters(filters: TransactionFilters): boolean {
  return filters.type !== 'all' || filters.categoryId !== null || filters.from !== null || filters.to !== null || sanitizeSearch(filters.search) !== '';
}
