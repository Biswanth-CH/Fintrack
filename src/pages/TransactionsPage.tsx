import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { Filter, Pencil, ReceiptText, Trash2, X } from 'lucide-react';
import { EmptyState } from '../components/EmptyState';
import { SearchExpand } from '../components/motion/SearchExpand';
import { CardArt } from '../components/finance/CardArt';
import { SwipeHint } from '../components/SwipeHint';
import { SwipeRow } from '../components/motion/SwipeRow';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { formatDay } from '../components/finance/format';
import { TransactionRow } from '../components/finance/TransactionRow';
import { DateField } from '../components/ui/DateField';
import { Select } from '../components/ui/Select';
import { SkeletonRows } from '../components/ui/Skeleton';
import { SkeletonHandoff } from '../components/ui/SkeletonHandoff';
import { todayKey } from '../domain/ledger';
import { DEFAULT_FILTERS, hasActiveFilters, SORT_LABELS, type SortOrder, type TransactionFilters, type TypeFilter } from '../domain/transactionQuery';
import { errorMessage } from '../services/cloud/cloudErrors';
import { mergePending, queryLocal } from '../domain/localQuery';
import { newId } from '../lib/ids';
import { useSubcategories } from '../hooks/useSubcategories';
import { deleteTransaction, getFinanceState, useFinance } from '../store/financeStore';
import { lastSeen } from '../store/freshness';
import { loadHistoryPage } from '../store/history';
import { showToast } from '../store/toastStore';
import { useSubcategoriesOn } from '../hooks/useSubcategories';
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
  return filters.type === 'all' ? SORT_LABELS[filters.sort] : `${type}, ${SORT_LABELS[filters.sort].toLowerCase()}`;
}

const EDITABLE: ReadonlySet<string> = new Set(['income', 'expense', 'transfer', 'card_payment']);

/** Filters survive moving to a transaction and back (module state, not persisted). */
let rememberedFilters: TransactionFilters = DEFAULT_FILTERS;

const listKey = (userId: string | null, filters: TransactionFilters) => `history:${userId ?? ''}:${JSON.stringify(filters)}`;

/** What the list can show before the server answers: the page seen last, else the latest rows the app holds. */
function firstRows(): TransactionListItem[] {
  const { userId, recent } = getFinanceState();
  return lastSeen.get<TransactionListItem[]>(listKey(userId, rememberedFilters)) ?? queryLocal(recent, rememberedFilters, 0).items;
}

export function TransactionsPage({ navigate }: PageProps) {
  const revision = useFinance((s) => s.revision);
  const userId = useFinance((s) => s.userId);
  const categories = useFinance((s) => s.categories);
  const withSubcategories = useSubcategoriesOn();
  const known = useFinance((s) => s.subcategories);
  const [filters, setFilters] = useState<TransactionFilters>(() => {
    // One that is switched off, deleted or moved meanwhile would filter without being seen.
    const { categoryId, subcategoryId } = rememberedFilters;
    if (subcategoryId && !(withSubcategories && known.some((each) => each.id === subcategoryId && each.categoryId === categoryId))) rememberedFilters = { ...rememberedFilters, subcategoryId: null };
    return rememberedFilters;
  });
  const subcategories = useSubcategories(filters.categoryId);
  const [searchText, setSearchText] = useState(rememberedFilters.search);
  const [showFilters, setShowFilters] = useState(rememberedFilters.from !== null || rememberedFilters.to !== null || rememberedFilters.categoryId !== null);
  const [items, setItems] = useState<TransactionListItem[]>(firstRows);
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
        lastSeen.set(listKey(userId, filters), rows);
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
      {/* One long bill: how to find things on top, then the transactions as its lines. */}
      <section className="card card--bill bill-page">
      <CardArt kind="bill" />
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
            onClick={() => update({ type: type.value, categoryId: null, subcategoryId: null })}
            data-testid={`type-${type.value}`}
          >
            {type.label}
          </button>
        ))}
      </div>

      {showFilters && (
        <section className="form filters" aria-label="Filters">
          <div className="field-pair">
            <div className="field">
              <label className="field__label" htmlFor={`${fieldId}-from`}>
                From
              </label>
              <DateField id={`${fieldId}-from`} optional value={filters.from ?? ''} max={filters.to ?? undefined} onChange={(from) => update({ from: from || null })} testId="filter-from" />
            </div>
            <div className="field">
              <label className="field__label" htmlFor={`${fieldId}-to`}>
                To
              </label>
              <DateField id={`${fieldId}-to`} optional value={filters.to ?? ''} min={filters.from ?? undefined} onChange={(to) => update({ to: to || null })} testId="filter-to" />
            </div>
          </div>
          <div className="field-pair filters__choices">
          {filters.type !== 'transfer' && (
            <div className="field">
              <label className="field__label" htmlFor={`${fieldId}-category`}>
                Category
              </label>
              <Select
                id={`${fieldId}-category`}
                value={filters.categoryId ?? ''}
                options={[{ value: '', label: 'All' }, ...visibleCategories.map((category) => ({ value: category.id, label: category.name, hint: category.archivedAt ? 'deleted' : filters.type === 'all' ? category.kind : undefined }))]}
                onChange={(categoryId) => update({ categoryId: categoryId || null, subcategoryId: null })}
                testId="filter-category"
              />
            </div>
          )}
          {subcategories.length > 0 && (
            <div className="field">
              <label className="field__label" htmlFor={`${fieldId}-subcategory`}>
                Subcategory
              </label>
              <Select
                id={`${fieldId}-subcategory`}
                value={filters.subcategoryId ?? ''}
                options={[{ value: '', label: 'All' }, ...subcategories.map((each) => ({ value: each.id, label: each.name }))]}
                onChange={(subcategoryId) => update({ subcategoryId: subcategoryId || null })}
                testId="filter-subcategory"
              />
            </div>
          )}
          <div className="field">
            <label className="field__label" htmlFor={`${fieldId}-sort`}>
              Sort
            </label>
            <Select id={`${fieldId}-sort`} value={filters.sort} options={(Object.keys(SORT_LABELS) as SortOrder[]).map((sort) => ({ value: sort, label: SORT_LABELS[sort] }))} onChange={(sort) => update({ sort })} testId="filter-sort" />
          </div>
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
          Offline. Older transactions show when you’re back online.
        </p>
      )}

      <SkeletonHandoff loading={loading && shown.length === 0} skeleton={<SkeletonRows rows={6} />}>
      {shown.length === 0 ? (
        <section>
          <EmptyState
            icon={<ReceiptText size={28} aria-hidden="true" />}
            title={hasActiveFilters(filters) ? 'No matches' : 'No transactions yet'}
            message={hasActiveFilters(filters) ? 'Try a different search or filter.' : 'Add your first one.'}
            action={
              hasActiveFilters(filters) ? undefined : (
                <button type="button" className="button button--primary" onClick={() => navigate({ name: 'add' })} aria-label="Add transaction">
                  Add
                </button>
              )
            }
          />
        </section>
      ) : (
        <div className="hinted">
        <SwipeHint on="transaction" />
        <section className="list--swipe bill-list cascade" aria-busy={loading} data-testid="tx-list">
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
        </div>
      )}
      </SkeletonHandoff>

      {hasMore && (
        <button type="button" className="button button--ghost button--block" onClick={loadMore} disabled={loading} data-testid="load-more">
          {loading ? 'Loading…' : 'Load more'}
        </button>
      )}
      </section>
      <ConfirmDialog
        isOpen={deleting !== null}
        title="Delete this transaction?"
        description="Balances and totals will change."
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
