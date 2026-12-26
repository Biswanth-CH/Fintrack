import { planListQuery, type TransactionFilters } from '../../domain/transactionQuery';
import { isTime, type Axis, type ReportRow } from '../../domain/customChart';
import { TABLE_PAGE, type SearchFilters, type Sort } from '../../domain/customQuery';
import type { ValidEntry, ValidTransfer } from '../../domain/ledger';
import { getSupabase } from '../../lib/supabaseClient';
import type { DateKey, PaymentMethod, PeriodTotal, TransactionKind, TransactionListItem } from '../../types/finance';
import { CloudError, ensureOk, isMissingRelationError, NEEDS_UPDATE } from './cloudErrors';
import { asRow, asRows, decimalText, int, minor, minorOrNull, str, strOrNull, type Row } from './rows';

export interface SearchPage {
  total: number;
  items: TransactionListItem[];
  /** Income and expense of all of them, by currency. Null until the Phase 17 migration has run. */
  sums: Pick<ReportRow, 'kind' | 'currency' | 'totalMinor'>[] | null;
}

/** Everything the view has: naming the subcategory columns would fail until the Phase 16 migration has run. */
const LIST_COLUMNS = '*';

function side(row: Row, prefix: 'primary' | 'counter'): TransactionListItem['primary'] {
  const accountId = strOrNull(row, `${prefix}_account_id`);
  const amountMinor = minorOrNull(row, `${prefix}_amount_minor`);
  const currency = strOrNull(row, `${prefix}_currency`);
  if (!accountId || amountMinor === null || !currency) return null;
  return { accountId, amountMinor, currency, accountName: strOrNull(row, `${prefix}_account_name`) ?? 'Removed account' };
}

function toItem(row: Row): TransactionListItem {
  return {
    id: str(row, 'id'),
    kind: str(row, 'kind') as TransactionKind,
    occurredOn: str(row, 'occurred_on'),
    description: str(row, 'description'),
    notes: str(row, 'notes'),
    categoryId: strOrNull(row, 'category_id'),
    categoryName: strOrNull(row, 'category_name'),
    categoryIcon: strOrNull(row, 'category_icon'),
    subcategoryId: strOrNull(row, 'subcategory_id'),
    subcategoryName: strOrNull(row, 'subcategory_name'),
    paymentMethod: strOrNull(row, 'payment_method') as PaymentMethod | null,
    transferRate: decimalText(row, 'transfer_rate'),
    version: int(row, 'version'),
    createdAt: str(row, 'created_at'),
    primary: side(row, 'primary'),
    counter: side(row, 'counter'),
  };
}

/** Creates or edits an income / expense (one database transaction, retry-safe by operation id). */
export async function saveEntry(id: string, entry: ValidEntry, expectedVersion: number | null, operationId: string): Promise<void> {
  // Without a word about the subcategory the older function is used, which leaves it alone.
  const subcategory = entry.subcategoryId === undefined ? null : { p_subcategory_id: entry.subcategoryId };
  ensureOk(
    await getSupabase().rpc(subcategory ? 'save_entry' : 'save_transaction', {
      ...subcategory,
      p_id: id,
      p_kind: entry.kind,
      p_account_id: entry.accountId,
      p_amount_minor: entry.amountMinor,
      p_occurred_on: entry.occurredOn,
      p_description: entry.description,
      p_notes: entry.notes,
      p_category_id: entry.categoryId,
      p_payment_method: entry.paymentMethod,
      p_expected_version: expectedVersion,
      p_operation_id: operationId,
    }),
    'Could not save the transaction.',
  );
}

export async function saveTransfer(id: string, transfer: ValidTransfer, expectedVersion: number | null, operationId: string): Promise<void> {
  ensureOk(
    await getSupabase().rpc('save_transfer', {
      p_id: id,
      p_from_account_id: transfer.fromAccountId,
      p_to_account_id: transfer.toAccountId,
      p_from_amount_minor: transfer.fromAmountMinor,
      p_to_amount_minor: transfer.toAmountMinor,
      p_rate: transfer.rate,
      p_occurred_on: transfer.occurredOn,
      p_description: transfer.description,
      p_notes: transfer.notes,
      p_expected_version: expectedVersion,
      p_operation_id: operationId,
    }),
    'Could not save the transfer.',
  );
}

/** Soft delete: the record stays for the audit trail but stops affecting balances and reports. */
export async function deleteTransaction(id: string, expectedVersion: number, operationId: string): Promise<void> {
  ensureOk(await getSupabase().rpc('delete_transaction', { p_id: id, p_expected_version: expectedVersion, p_operation_id: operationId }), 'Could not delete the transaction.');
}

/**
 * Several at once, all or none. Adjustments and opening balances only leave the lists: the balance stays. An older
 * database would take them out of the balance, so there is no falling back to deleting one by one.
 */
export async function deleteTransactions(items: readonly { id: string; version: number }[], operationId: string): Promise<void> {
  const result = await getSupabase().rpc('delete_transactions', { p_items: items.map(({ id, version }) => ({ id, version })), p_operation_id: operationId });
  if (result.error && isMissingRelationError(result.error)) throw new CloudError(NEEDS_UPDATE, 'validation');
  ensureOk(result, 'Could not delete the transactions.');
}

/** One page of history for the given filters, plus whether more pages exist. */
export async function listTransactions(filters: TransactionFilters, page: number): Promise<{ items: TransactionListItem[]; hasMore: boolean }> {
  const plan = planListQuery(filters, page);
  let query = getSupabase().from('transaction_list').select(LIST_COLUMNS);
  if (plan.search) query = query.ilike('search_text', `%${plan.search}%`);
  if (plan.kinds) query = query.in('kind', plan.kinds);
  if (plan.categoryId) query = query.eq('category_id', plan.categoryId);
  if (plan.subcategoryId) query = query.eq('subcategory_id', plan.subcategoryId);
  if (plan.from) query = query.gte('occurred_on', plan.from);
  if (plan.to) query = query.lte('occurred_on', plan.to);
  for (const { column, ascending } of plan.order) query = query.order(column, { ascending });
  // One extra row tells whether another page exists without a separate count query.
  const data = ensureOk(await query.range(plan.range[0], plan.range[1] + 1), 'Could not load transactions.');
  const rows = asRows(data).map(toItem);
  const pageSize = plan.range[1] - plan.range[0] + 1;
  return { items: rows.slice(0, pageSize), hasMore: rows.length > pageSize };
}

/** Most recent operations. */
export async function recentTransactions(limit: number): Promise<TransactionListItem[]> {
  const query = getSupabase().from('transaction_list').select(LIST_COLUMNS);
  const data = ensureOk(
    await query.order('occurred_on', { ascending: false }).order('created_at', { ascending: false }).limit(limit),
    'Could not load recent transactions.',
  );
  return asRows(data).map(toItem);
}

/** Latest operations of each given account (either side of a transfer), newest first, in one request. */
export async function recentForAccounts(accountIds: readonly string[], limit: number): Promise<TransactionListItem[]> {
  if (accountIds.length === 0) return [];
  const result = await getSupabase().rpc('recent_account_transactions', { p_account_ids: [...accountIds], p_limit: limit }).select(LIST_COLUMNS);
  if (!result.error || !isMissingRelationError(result.error)) return asRows(ensureOk(result, 'Could not load recent transactions.')).map(toItem);
  // Until the Phase 11 migration has run: one request per account, as before.
  const lists = await Promise.all(
    accountIds.map(async (id) =>
      asRows(
        ensureOk(
          await getSupabase()
            .from('transaction_list')
            .select(LIST_COLUMNS)
            .or(`primary_account_id.eq.${id},counter_account_id.eq.${id}`)
            .order('occurred_on', { ascending: false })
            .order('created_at', { ascending: false })
            .limit(limit),
          'Could not load recent transactions.',
        ),
      ).map(toItem),
    ),
  );
  const unique = [...new Map(lists.flat().map((item) => [item.id, item])).values()];
  return unique.sort((a, b) => b.occurredOn.localeCompare(a.occurredOn) || b.createdAt.localeCompare(a.createdAt));
}

export async function getTransaction(id: string): Promise<TransactionListItem | null> {
  const data = ensureOk(await getSupabase().from('transaction_list').select(LIST_COLUMNS).eq('id', id).maybeSingle(), 'Could not load the transaction.');
  return data ? toItem(asRow(data)) : null;
}

/** The custom report's functions are not there yet (Phase 16), or don't know descriptions yet (Phase 17). */
const needsUpdate = (error: { code?: string; message?: string }): boolean => isMissingRelationError(error) || (error.code === '22023' && /^Unknown (grouping|filters)/.test(error.message ?? ''));

const timeZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';

/** The custom report as a chart: counted by the database, by day or by group. Null until the migrations it needs have run. */
export async function reportTransactions(filters: SearchFilters, axis: Axis): Promise<ReportRow[] | null> {
  const result = await getSupabase().rpc('report_transactions', { p_filters: filters, p_group: isTime(axis) ? 'day' : axis, p_time_zone: timeZone() });
  if (result.error && needsUpdate(result.error)) return null;
  return asRows(ensureOk(result, 'Could not fetch the report.')).map((row) => ({
    key: strOrNull(row, 'key'),
    label: strOrNull(row, 'label'),
    icon: strOrNull(row, 'icon'),
    kind: str(row, 'kind') as TransactionKind,
    currency: str(row, 'currency'),
    count: int(row, 'entry_count'),
    totalMinor: minor(row, 'total_minor'),
    subcategoryId: strOrNull(row, 'subcategory_id'),
    subcategoryName: strOrNull(row, 'subcategory_name'),
  }));
}

/** One page of the custom report, and how many there are in all and what they add up to. Null until the migrations it needs have run. */
export async function searchTransactions(filters: SearchFilters, sort: Sort, offset: number): Promise<SearchPage | null> {
  const result = await getSupabase().rpc('search_transactions', {
    p_filters: filters,
    p_sort: sort.column,
    p_descending: sort.descending,
    p_time_zone: timeZone(),
    p_limit: TABLE_PAGE,
    p_offset: offset,
  });
  if (result.error && needsUpdate(result.error)) return null;
  const found = asRow(ensureOk(result, 'Could not fetch transactions.'));
  const sums = found.sums === undefined ? null : asRows(found.sums).map((row) => ({ kind: str(row, 'kind') as TransactionKind, currency: str(row, 'currency'), totalMinor: minor(row, 'total_minor') }));
  return { total: int(found, 'total'), items: asRows(found.rows).map(toItem), sums };
}

/** Income and expense totals per currency for a date range (transfers never count). */
export async function periodTotals(from: DateKey, to: DateKey): Promise<PeriodTotal[]> {
  const data = ensureOk(await getSupabase().rpc('period_totals', { p_from: from, p_to: to }), 'Could not load totals.');
  return asRows(data).map((row) => ({ kind: str(row, 'kind') === 'income' ? 'income' : 'expense', currency: str(row, 'currency'), totalMinor: minor(row, 'total_minor') }));
}
