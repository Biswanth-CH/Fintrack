import { useEffect, useId, useMemo, useState } from 'react';
import { Filter, ReceiptText, X } from 'lucide-react';
import { EmptyState } from '../components/EmptyState';
import { SearchExpand } from '../components/motion/SearchExpand';
import { CardArt } from '../components/finance/CardArt';
import { SelectButton, SelectionBar, TransactionList, useSelection } from '../components/finance/TransactionList';
import { DateField } from '../components/ui/DateField';
import { Select } from '../components/ui/Select';
import { SkeletonRows } from '../components/ui/Skeleton';
import { SkeletonHandoff } from '../components/ui/SkeletonHandoff';
import { DEFAULT_FILTERS, hasActiveFilters, hiddenRecords, SORT_LABELS, type SortOrder, type TransactionFilters, type TypeFilter } from '../domain/transactionQuery';
import { useSubcategories } from '../hooks/useSubcategories';
import { useTransactionPages } from '../hooks/useTransactionPages';
import { useFinance } from '../store/financeStore';
import { useUiPreferences } from '../store/uiPreferencesStore';
import { useSubcategoriesOn } from '../hooks/useSubcategories';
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

/** Filters survive moving to a transaction and back (module state, not persisted). */
let rememberedFilters: TransactionFilters = DEFAULT_FILTERS;

export function TransactionsPage({ navigate }: PageProps) {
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
  const hideAdjustments = useUiPreferences((p) => p.hideAdjustments);
  const hideOpeningBalances = useUiPreferences((p) => p.hideOpeningBalances);
  const asked = useMemo<TransactionFilters>(() => ({ ...filters, ...hiddenRecords({ hideAdjustments, hideOpeningBalances }) }), [filters, hideAdjustments, hideOpeningBalances]);
  const { shown, loading, error, fromCache, hasMore, loadMore } = useTransactionPages(asked);
  const selection = useSelection(shown);
  const fieldId = useId();

  useEffect(() => {
    rememberedFilters = filters;
  }, [filters]);

  // Debounce typing into the search box.
  useEffect(() => {
    const timer = window.setTimeout(() => setFilters((f) => (f.search === searchText ? f : { ...f, search: searchText })), 250);
    return () => window.clearTimeout(timer);
  }, [searchText]);

  const update = (patch: Partial<TransactionFilters>) => setFilters((f) => ({ ...f, ...patch }));
  const byDay = filters.sort === 'newest' || filters.sort === 'oldest';
  const visibleCategories = categories.filter((c) => filters.type === 'all' || c.kind === filters.type);

  return (
    <div className="page">
      {/* One long bill: how to find things on top, then the transactions as its lines. */}
      <section className="card card--bill bill-page">
      <CardArt kind="bill" />
      <div className="search-row">
        <SearchExpand value={searchText} onChange={setSearchText} title={<p className="search-row__title">{selection.on ? `${selection.chosen.length} selected` : filterSummary(filters)}</p>} />
        <button type="button" className={`icon-button${showFilters ? ' is-active' : ''}`} onClick={() => setShowFilters((v) => !v)} aria-expanded={showFilters} aria-label="More filters" data-testid="tx-filters">
          <Filter size={18} aria-hidden="true" />
        </button>
        <SelectButton selection={selection} disabled={shown.length === 0} />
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
        <TransactionList items={shown} byDay={byDay} loading={loading} selection={selection} navigate={navigate} />
      )}
      </SkeletonHandoff>

      {hasMore && (
        <button type="button" className="button button--ghost button--block" onClick={loadMore} disabled={loading} data-testid="load-more">
          {loading ? 'Loading…' : 'Load more'}
        </button>
      )}
      <SelectionBar selection={selection} total={shown.length} />
      </section>
    </div>
  );
}
