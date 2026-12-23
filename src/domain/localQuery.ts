import type { TransactionListItem } from '../types/finance';
import { PAGE_SIZE, planListQuery, type TransactionFilters } from './transactionQuery';

/**
 * The Transactions screen's filters applied on the device (Phase 8): used offline over the
 * transactions cached in IndexedDB, and to place not-yet-synced changes into the server's list.
 * Same rules as planListQuery / the transaction_list view, so online and offline agree.
 */

/** What the server's search_text holds: description, notes, category, subcategory and account names. */
export function searchTextOf(item: TransactionListItem): string {
  return [item.description, item.notes, item.categoryName, item.subcategoryName, item.primary?.accountName, item.counter?.accountName].filter(Boolean).join(' ').toLowerCase();
}

function absAmount(item: TransactionListItem): number {
  return Math.abs(item.primary?.amountMinor ?? item.counter?.amountMinor ?? 0);
}

export function matchesFilters(item: TransactionListItem, filters: TransactionFilters): boolean {
  const plan = planListQuery(filters, 0);
  if (plan.kinds && !plan.kinds.includes(item.kind)) return false;
  if (plan.categoryId && item.categoryId !== plan.categoryId) return false;
  if (plan.subcategoryId && item.subcategoryId !== plan.subcategoryId) return false;
  if (plan.from && item.occurredOn < plan.from) return false;
  if (plan.to && item.occurredOn > plan.to) return false;
  if (plan.search && !plan.search.split(' ').every((word) => searchTextOf(item).includes(word))) return false;
  return true;
}

export function compareForSort(filters: TransactionFilters): (a: TransactionListItem, b: TransactionListItem) => number {
  const byDate = (a: TransactionListItem, b: TransactionListItem) => a.occurredOn.localeCompare(b.occurredOn) || a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id);
  switch (filters.sort) {
    case 'newest':
      return (a, b) => -byDate(a, b) || a.id.localeCompare(b.id);
    case 'oldest':
      return byDate;
    case 'amount_desc':
      return (a, b) => absAmount(b) - absAmount(a) || b.occurredOn.localeCompare(a.occurredOn) || a.id.localeCompare(b.id);
    case 'amount_asc':
      return (a, b) => absAmount(a) - absAmount(b) || b.occurredOn.localeCompare(a.occurredOn) || a.id.localeCompare(b.id);
  }
}

/** One page of the filtered, sorted list, from items held on the device. */
export function queryLocal(items: readonly TransactionListItem[], filters: TransactionFilters, page: number): { items: TransactionListItem[]; hasMore: boolean } {
  const all = items.filter((item) => matchesFilters(item, filters)).sort(compareForSort(filters));
  const start = Math.max(0, Math.floor(page)) * PAGE_SIZE;
  return { items: all.slice(start, start + PAGE_SIZE), hasMore: all.length > start + PAGE_SIZE };
}

/**
 * Puts this device's unsynced changes into a list that came from the server (or the cache):
 * deleted rows disappear, edited rows are replaced, new rows that match the filters are added,
 * and the list is re-sorted. Only the first page receives new rows.
 */
export function mergePending(
  items: readonly TransactionListItem[],
  pendingRows: readonly TransactionListItem[],
  deletedIds: readonly string[],
  filters: TransactionFilters,
  firstPage: boolean,
): TransactionListItem[] {
  const deleted = new Set(deletedIds);
  const pending = new Map(pendingRows.map((row) => [row.id, row]));
  const merged = items.filter((item) => !deleted.has(item.id)).map((item) => pending.get(item.id) ?? item).filter((item) => matchesFilters(item, filters));
  if (firstPage) {
    const present = new Set(merged.map((item) => item.id));
    for (const row of pendingRows) if (!present.has(row.id) && !deleted.has(row.id) && matchesFilters(row, filters)) merged.push(row);
  }
  return merged.sort(compareForSort(filters));
}
