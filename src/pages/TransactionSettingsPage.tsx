import { useMemo, useState } from 'react';
import { Landmark, ReceiptText, Scale } from 'lucide-react';
import { EmptyState } from '../components/EmptyState';
import { CardArt } from '../components/finance/CardArt';
import { PageHeader } from '../components/finance/PageHeader';
import { SelectButton, SelectionBar, TransactionList, useSelection } from '../components/finance/TransactionList';
import { SettingsSwitch } from '../components/SettingsRow';
import { SkeletonRows } from '../components/ui/Skeleton';
import { SkeletonHandoff } from '../components/ui/SkeletonHandoff';
import { DEFAULT_FILTERS, hiddenRecords, SORT_LABELS, type BalanceRecordKind, type TransactionFilters, type TypeFilter } from '../domain/transactionQuery';
import { useTransactionPages } from '../hooks/useTransactionPages';
import { updateUiPreferences, useUiPreferences } from '../store/uiPreferencesStore';
import type { PageProps } from './pageProps';

type Show = TypeFilter | BalanceRecordKind;
const SHOWS: { value: Show; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'expense', label: 'Expenses' },
  { value: 'income', label: 'Income' },
  { value: 'transfer', label: 'Transfers' },
  { value: 'adjustment', label: 'Adjustments' },
  { value: 'opening_balance', label: 'Opening' },
];

/** Profile → Transactions: adjustments and opening balances in or out of the lists, and tidying up. Both can be found here also while they are hidden. */
export function TransactionSettingsPage({ navigate, goBack }: PageProps) {
  const hideAdjustments = useUiPreferences((p) => p.hideAdjustments);
  const hideOpeningBalances = useUiPreferences((p) => p.hideOpeningBalances);
  const [show, setShow] = useState<Show>('all');
  const filters = useMemo<TransactionFilters>(
    () => (show === 'adjustment' || show === 'opening_balance' ? { ...DEFAULT_FILTERS, only: show } : { ...DEFAULT_FILTERS, type: show, ...hiddenRecords({ hideAdjustments, hideOpeningBalances }) }),
    [show, hideAdjustments, hideOpeningBalances],
  );
  const { shown, loading, error, hasMore, loadMore } = useTransactionPages(filters);
  const selection = useSelection(shown);

  return (
    <div className="page">
      <PageHeader title="Transactions" onBack={goBack} />
      <section className="card settings-list" aria-label="Lists">
        <SettingsSwitch icon={Scale} label="Hide balance adjustments" checked={hideAdjustments} onChange={(on) => updateUiPreferences(() => ({ hideAdjustments: on }))} testId="hide-adjustments" />
        <SettingsSwitch icon={Landmark} label="Hide opening balances" checked={hideOpeningBalances} onChange={(on) => updateUiPreferences(() => ({ hideOpeningBalances: on }))} testId="hide-opening-balances" />
      </section>
      <section className="card card--bill bill-page" aria-label="Transactions">
        <CardArt kind="bill" />
        <div className="search-row">
          <p className="search-row__title">{selection.on ? `${selection.chosen.length} selected` : SORT_LABELS.newest}</p>
          <SelectButton selection={selection} disabled={shown.length === 0} />
        </div>
        <div className="chips" role="radiogroup" aria-label="Type">
          {SHOWS.map(({ value, label }) => (
            <button key={value} type="button" role="radio" aria-checked={show === value} className={`chip${show === value ? ' is-selected' : ''}`} onClick={() => setShow(value)} data-testid={`show-${value}`}>
              {label}
            </button>
          ))}
        </div>
        {error && (
          <p className="inline-alert" role="alert">
            {error}
          </p>
        )}
        <SkeletonHandoff loading={loading && shown.length === 0} skeleton={<SkeletonRows rows={6} />}>
          {shown.length === 0 ? <EmptyState icon={<ReceiptText size={28} aria-hidden="true" />} title={show === 'adjustment' ? 'No adjustments' : show === 'opening_balance' ? 'No opening balances' : 'No transactions'} /> : <TransactionList items={shown} byDay loading={loading} selection={selection} navigate={navigate} />}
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
