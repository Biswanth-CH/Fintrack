import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { Filter, Pencil, ReceiptText, Trash2, X } from 'lucide-react';
import { EmptyState } from '../components/EmptyState';
import { SearchExpand } from '../components/motion/SearchExpand';
import { SwipeRow } from '../components/motion/SwipeRow';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { formatDay } from '../components/finance/format';
import { TransactionRow } from '../components/finance/TransactionRow';
import { SkeletonScreen } from '../components/ui/Skeleton';
import { SkeletonHandoff } from '../components/ui/SkeletonHandoff';
import { todayKey } from '../domain/ledger';
import { DEFAULT_FILTERS, hasActiveFilters, SORT_LABELS, type SortOrder, type TransactionFilters, type TypeFilter } from '../domain/transactionQuery';
import { errorMessage } from '../services/cloud/cloudErrors';
import { mergePending } from '../domain/localQuery';
import { newId } from '../lib/ids';
import { deleteTransaction, useFinance } from '../store/financeStore';
import { loadHistoryPage } from '../store/history';
import { showToast } from '../store/toastStore';
import type { TransactionListItem } from '../types/finance';
import type { PageProps } from './pageProps';

const TYPES: { value: TypeFilter; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'expense', label: 'Expenses' },
  { value: 'income', label: 'Income' },
  { value: 'transfer', label: 'Transfers' },
];

function filterSummary(filters: TransactionFilters): string {
  const type = TYPES.find((t) => t.value === filters.type)?.label ?? 'All';
  return `${filters.type === 'all' ? 'All transactions' : type} · ${SORT_LABELS[filters.sort].toLowerCase()}`;
}

const EDITABLE: ReadonlySet<string> = new Set(['income', 'expense', 'transfer', 'card_payment']);

/** Filters survive moving to a transaction and back (module state, not persisted). */
let rememberedFilters: TransactionFilters = DEFAULT_FILTERS;

export function TransactionsPage({ navigate }: PageProps) {
  const revision = useFinance((s) => s.revision);
  const userId = useFinance((s) => s.userId);
  const categories = useFinance((s) => s.categories);
  const [filters, setFilters] = useState<TransactionFilters>(rememberedFilters);
  const [searchText, setSearchText] = useState(rememberedFilters.search);
  const [showFilters, setShowFilters] = useState(rememberedFilters.from !== null || rememberedFilters.to !== null || rememberedFilters.categoryId !== null);
  const [items, setItems] = useState<TransactionListItem[]>([]);
  const [page, setPage] = useState(0);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [fromCache, setFromCache] = useState(false);
  const pendingRows = useFinance((s) => s.pendingRows);
  const pendingDeletedIds = useFinance((s) => s.pendingDeletedIds);
  const [deleting, setDeleting] = useState<TransactionListItem | null>(null);
  const cancelDelete = useCallback(() => setDeleting(null), []);
  const request = useRef(0);
  const fieldId = useId();

  useEffect(() => {
    rememberedFilters = filters;
  }, [filters]);

  // Debounce typing into the search box.
  useEffect(() => {
    const timer = window.setTimeout(() => setFilters((f) => (f.search === searchText ? f : { ...f, search: searchText })), 250);
    return () => window.clearTimeout(timer);
  }, [searchText]);

  useEffect(() => {
    if (!userId) return;
    const mine = ++request.current;
    setLoading(true);
    loadHistoryPage(filters, 0)
      .then(({ items: rows, hasMore: more, fromCache: cached }) => {
        setFromCache(cached);
        if (mine !== request.current) return;
        setItems(rows);
        setHasMore(more);
        setPage(0);
        setError(null);
      })
      .catch((cause: unknown) => mine === request.current && setError(errorMessage(cause)))
      .finally(() => mine === request.current && setLoading(false));
  }, [filters, revision, userId]);

  const loadMore = () => {
    const mine = ++request.current;
    setLoading(true);
    loadHistoryPage(filters, page + 1)
      .then(({ items: rows, hasMore: more, fromCache: cached }) => {
        setFromCache(cached);
        if (mine !== request.current) return;
        setItems((current) => [...current, ...rows.filter((row) => !current.some((c) => c.id === row.id))]);
        setHasMore(more);
        setPage((p) => p + 1);
      })
      .catch((cause: unknown) => mine === request.current && setError(errorMessage(cause)))
      .finally(() => mine === request.current && setLoading(false));
  };

  // Changes made on this device and not synced yet, placed into the list.
  const shown = useMemo(() => mergePending(items, pendingRows, pendingDeletedIds, filters, true), [items, pendingRows, pendingDeletedIds, filters]);

  const update = (patch: Partial<TransactionFilters>) => setFilters((f) => ({ ...f, ...patch }));
  const today = todayKey();
  const byDay = filters.sort === 'newest' || filters.sort === 'oldest';
  const visibleCategories = categories.filter((c) => filters.type === 'all' || c.kind === filters.type);

  return (
    <div className="page">
      <div className="search-row">
        <SearchExpand value={searchText} onChange={setSearchText} title={<p className="search-row__title">{filterSummary(filters)}</p>} />
        <button type="button" className={`icon-button${showFilters ? ' is-active' : ''}`} onClick={() => setShowFilters((v) => !v)} aria-expanded={showFilters} aria-label="More filters" data-testid="tx-filters">
          <Filter size={18} aria-hidden="true" />
        </button>
      </div>

      <div className="chips" role="radiogroup" aria-label="Type">
        {TYPES.map((type) => (
          <button
            key={type.value}
            type="button"
            role="radio"
            aria-checked={filters.type === type.value}
            className={`chip${filters.type === type.value ? ' is-selected' : ''}`}
            onClick={() => update({ type: type.value, categoryId: null })}
            data-testid={`type-${type.value}`}
          >
            {type.label}
          </button>
        ))}
      </div>

      {showFilters && (
        <section className="card form filters">
          <div className="field-pair">
            <div className="field">
              <label className="field__label" htmlFor={`${fieldId}-from`}>
                From
              </label>
              <input id={`${fieldId}-from`} type="date" className="field__input" value={filters.from ?? ''} onChange={(e) => update({ from: e.target.value || null })} data-testid="filter-from" />
            </div>
            <div className="field">
              <label className="field__label" htmlFor={`${fieldId}-to`}>
                To
              </label>
              <input id={`${fieldId}-to`} type="date" className="field__input" value={filters.to ?? ''} onChange={(e) => update({ to: e.target.value || null })} data-testid="filter-to" />
            </div>
          </div>
          {filters.type !== 'transfer' && (
            <div className="field">
              <label className="field__label" htmlFor={`${fieldId}-category`}>
                Category
              </label>
              <select id={`${fieldId}-category`} className="field__input field__select" value={filters.categoryId ?? ''} onChange={(e) => update({ categoryId: e.target.value || null })} data-testid="filter-category">
                <option value="">All categories</option>
                {visibleCategories.map((category) => (
                  <option key={category.id} value={category.id}>
                    {category.name}
                    {category.archivedAt ? ' (deleted)' : ''} · {category.kind}
                  </option>
                ))}
              </select>
            </div>
          )}
          <div className="field">
            <label className="field__label" htmlFor={`${fieldId}-sort`}>
              Sort
            </label>
            <select id={`${fieldId}-sort`} className="field__input field__select" value={filters.sort} onChange={(e) => update({ sort: e.target.value as SortOrder })} data-testid="filter-sort">
              {(Object.keys(SORT_LABELS) as SortOrder[]).map((sort) => (
                <option key={sort} value={sort}>
                  {SORT_LABELS[sort]}
                </option>
              ))}
            </select>
          </div>
          {hasActiveFilters(filters) && (
            <button
              type="button"
              className="link-button"
              onClick={() => {
                setSearchText('');
                setFilters({ ...DEFAULT_FILTERS, sort: filters.sort });
              }}
            >
              <X size={16} aria-hidden="true" /> Clear filters
            </button>
          )}
        </section>
      )}

      {error && (
        <p className="inline-alert" role="alert">
          {error}
        </p>
      )}

      {fromCache && (
        <p className="inline-note" role="status" data-testid="tx-offline-note">
          Offline: showing transactions saved on this device. Older ones appear when you’re back online.
        </p>
      )}

      <SkeletonHandoff loading={loading && shown.length === 0} skeleton={<SkeletonScreen variant="list" label="Loading transactions…" />}>
      {shown.length === 0 ? (
        <section className="card">
          <EmptyState
            icon={<ReceiptText size={28} aria-hidden="true" />}
            title={hasActiveFilters(filters) ? 'No matches' : 'No transactions yet'}
            message={hasActiveFilters(filters) ? 'Try a different search or filter.' : 'Everything you add appears here, newest first.'}
            action={
              hasActiveFilters(filters) ? undefined : (
                <button type="button" className="button button--primary" onClick={() => navigate({ name: 'add' })}>
                  Add transaction
                </button>
              )
            }
          />
        </section>
      ) : (
        <section className="card list--swipe cascade" aria-busy={loading} data-testid="tx-list">
          {shown.map((item, index) => {
            const previous = shown[index - 1];
            const header = byDay && (!previous || previous.occurredOn !== item.occurredOn);
            return (
              <div key={item.id} className="list__group">
                {header && <h3 className="list__day">{formatDay(item.occurredOn, today)}</h3>}
                <SwipeRow
                  testId="tx-swipe"
                  disabled={!EDITABLE.has(item.kind)}
                  actions={[
                    ...(item.kind === 'card_payment' ? [] : [{ label: 'Edit', icon: Pencil, tone: 'brand' as const, onPress: () => navigate({ name: 'transaction-edit', id: item.id }) }]),
                    { label: 'Delete', icon: Trash2, tone: 'danger', onPress: () => setDeleting(item) },
                  ]}
                >
                  <TransactionRow item={item} showDate={!byDay} onOpen={() => navigate({ name: 'transaction', id: item.id })} />
                </SwipeRow>
              </div>
            );
          })}
        </section>
      )}
      </SkeletonHandoff>

      {hasMore && (
        <button type="button" className="button button--ghost button--block" onClick={loadMore} disabled={loading} data-testid="load-more">
          {loading ? 'Loading…' : 'Load more'}
        </button>
      )}
      <ConfirmDialog
        isOpen={deleting !== null}
        title="Delete this transaction?"
        description="Balances and totals update right away. The record is kept in the audit history."
        confirmLabel="Delete"
        destructive
        onCancel={cancelDelete}
        onConfirm={() => {
          const target = deleting;
          setDeleting(null);
          if (target) deleteTransaction(target, newId()).then(() => showToast('Transaction deleted'), (cause: unknown) => showToast(errorMessage(cause), 'error'));
        }}
      />
    </div>
  );
}
