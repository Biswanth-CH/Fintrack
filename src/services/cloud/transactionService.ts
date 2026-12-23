import { planListQuery, type TransactionFilters } from '../../domain/transactionQuery';
import type { ValidEntry, ValidTransfer } from '../../domain/ledger';
import { getSupabase } from '../../lib/supabaseClient';
import type { DateKey, PaymentMethod, PeriodTotal, TransactionKind, TransactionListItem } from '../../types/finance';
import { ensureOk, isMissingRelationError } from './cloudErrors';
import { asRow, asRows, decimalText, int, minor, minorOrNull, str, strOrNull, type Row } from './rows';

const LIST_COLUMNS =
  'id, kind, occurred_on, description, notes, category_id, category_name, category_icon, payment_method, transfer_rate, version, created_at, ' +
  'primary_account_id, primary_amount_minor, primary_currency, primary_account_name, counter_account_id, counter_amount_minor, counter_currency, counter_account_name';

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
  ensureOk(
    await getSupabase().rpc('save_transaction', {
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

/** One page of history for the given filters, plus whether more pages exist. */
export async function listTransactions(filters: TransactionFilters, page: number): Promise<{ items: TransactionListItem[]; hasMore: boolean }> {
  const plan = planListQuery(filters, page);
  let query = getSupabase().from('transaction_list').select(LIST_COLUMNS);
  if (plan.search) query = query.ilike('search_text', `%${plan.search}%`);
  if (plan.kinds) query = query.in('kind', plan.kinds);
  if (plan.categoryId) query = query.eq('category_id', plan.categoryId);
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

/** How many transactions the person has. */
export async function countTransactions(): Promise<number> {
  const result = await getSupabase().from('transaction_list').select('id', { count: 'exact' }).limit(1);
  ensureOk(result, 'Could not count transactions.');
  return result.count ?? 0;
}

/** Income and expense totals per currency for a date range (transfers never count). */
export async function periodTotals(from: DateKey, to: DateKey): Promise<PeriodTotal[]> {
  const data = ensureOk(await getSupabase().rpc('period_totals', { p_from: from, p_to: to }), 'Could not load totals.');
  return asRows(data).map((row) => ({ kind: str(row, 'kind') === 'income' ? 'income' : 'expense', currency: str(row, 'currency'), totalMinor: minor(row, 'total_minor') }));
}
