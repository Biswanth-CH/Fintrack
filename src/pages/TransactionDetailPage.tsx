import { useState } from 'react';
import { Pencil, SearchX, Target, Trash2 } from 'lucide-react';
import { CardPaymentModal } from '../components/finance/CardPaymentModal';
import { ContributionModal } from '../components/finance/ContributionModal';
import { useGoals } from '../hooks/useGoals';
import { useCards } from '../hooks/useCards';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { EmptyState } from '../components/EmptyState';
import { Select } from '../components/ui/Select';
import { isBalanceRecord } from '../domain/transactionQuery';
import { deletedMessage, deletionEffect, nameOf } from '../components/finance/DeleteTransactionsDialog';
import { Facts } from '../components/finance/Facts';
import { formatTimestamp } from '../components/finance/format';
import { PageHeader } from '../components/finance/PageHeader';
import { CardArt } from '../components/finance/CardArt';
import { TransactionForm } from '../components/finance/TransactionForm';
import { rowAmount, rowTitle } from '../components/finance/TransactionRow';
import { SkeletonBlock } from '../components/ui/Skeleton';
import { paymentLabel } from '../domain/ledger';
import { useSubcategoryName } from '../hooks/useSubcategories';
import { useTransaction } from '../hooks/useTransaction';
import { newId } from '../lib/ids';
import { errorMessage } from '../services/cloud/cloudErrors';
import { deleteTransaction } from '../store/financeStore';
import { showToast } from '../store/toastStore';
import { formatMoney } from '../utils/money';
import type { PageProps } from './pageProps';
import { formatDate } from '../utils/intl';

const KIND_NAME: Record<string, string> = {
  income: 'Income',
  expense: 'Expense',
  transfer: 'Transfer',
  card_payment: 'Card payment',
  adjustment: 'Balance adjustment',
  opening_balance: 'Opening balance',
};

export function TransactionDetailPage({ id, navigate, goBack }: PageProps & { id: string }) {
  const { loading, item, error } = useTransaction(id);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [payOpen, setPayOpen] = useState(false);
  const [goalId, setGoalId] = useState('');
  const [goalOpen, setGoalOpen] = useState(false);
  const goals = useGoals();
  const cards = useCards(true);
  const subcategory = useSubcategoryName(item?.subcategoryId);

  if (!item) {
    return (
      <div className="page">
        <PageHeader title="Transaction" onBack={goBack} />
        {loading ? <SkeletonBlock height={160} /> : <EmptyState icon={<SearchX size={28} aria-hidden="true" />} title="Transaction not found" message={error ?? 'It may have been deleted.'} />}
      </div>
    );
  }

  const amount = rowAmount(item);
  const editable = item.kind === 'income' || item.kind === 'expense' || item.kind === 'transfer' || item.kind === 'card_payment';
  const card = item.kind === 'card_payment' ? cards.find((c) => c.account.id === item.counter?.accountId) : undefined;
  // Money that arrived (income, or the receiving side of a transfer) can count toward a goal in that currency.
  const arrived = item.kind === 'income' ? item.primary : item.kind === 'transfer' ? item.counter : null;
  const goalChoices = arrived ? goals.filter((g) => g.currency === arrived.currency && !g.follows) : [];
  const chosenGoal = goals.find((g) => g.id === goalId) ?? null;
  const rows: [string, string][] = [
    ['Date', formatDate(new Date(`${item.occurredOn}T00:00:00`), { weekday: 'short', day: 'numeric', month: 'long', year: 'numeric' })],
  ];
  if (item.kind === 'transfer' || item.kind === 'card_payment') {
    if (item.primary) rows.push(['From', item.primary.accountName], ['Sent', formatMoney(Math.abs(item.primary.amountMinor), item.primary.currency)]);
    if (item.counter) rows.push(['To', item.counter.accountName], ['Received', formatMoney(item.counter.amountMinor, item.counter.currency)]);
    if (item.transferRate && item.primary && item.counter) rows.push(['Rate', `1 ${item.primary.currency} = ${item.transferRate.replace(/\.?0+$/, '')} ${item.counter.currency}`]);
  } else {
    if (item.primary) rows.push(['Account', item.primary.accountName]);
    if (item.categoryName) rows.push(['Category', item.categoryName]);
    if (subcategory) rows.push(['Subcategory', subcategory]);
    if (item.paymentMethod) rows.push(['Payment method', paymentLabel(item.paymentMethod)]);
  }
  if (item.notes) rows.push(['Notes', item.notes]);
  rows.push(['Recorded', formatTimestamp(item.createdAt)]);

  const remove = async () => {
    setConfirmOpen(false);
    setDeleting(true);
    try {
      await deleteTransaction(item, newId());
      showToast(deletedMessage(item));
      goBack();
    } catch (cause) {
      showToast(errorMessage(cause), 'error');
      setDeleting(false);
    }
  };

  return (
    <div className="page">
      <PageHeader title={rowTitle(item)} onBack={goBack} />
      <section className="card card--bill tx-detail">
        <CardArt kind="bill" />
        <span className="metric__label">{KIND_NAME[item.kind] ?? item.kind}</span>
        <p className={`tx-detail__amount amount--${amount.tone}`} data-testid="tx-detail-amount">
          {amount.text}
        </p>
        <Facts items={rows.map(([label, value]) => ({ label, value }))} />
      {editable ? (
        <div className="bill-footer bill-footer--still">
          <button type="button" className="button button--ghost" onClick={() => (item.kind === 'card_payment' ? setPayOpen(true) : navigate({ name: 'transaction-edit', id: item.id }))} data-testid="tx-edit">
            <Pencil size={18} aria-hidden="true" /> Edit
          </button>
          <button type="button" className="button button--danger" onClick={() => setConfirmOpen(true)} disabled={deleting} data-testid="tx-delete">
            <Trash2 size={18} aria-hidden="true" /> {deleting ? 'Deleting…' : 'Delete'}
          </button>
        </div>
      ) : (
        <p className="card__text">{isBalanceRecord(item) ? 'To correct this, adjust the balance in the account.' : ''}</p>
      )}
      {isBalanceRecord(item) && (
        <div className="bill-footer bill-footer--still">
          <button type="button" className="button button--danger" onClick={() => setConfirmOpen(true)} disabled={deleting} data-testid="tx-delete">
            <Trash2 size={18} aria-hidden="true" /> {deleting ? 'Deleting…' : 'Delete'}
          </button>
        </div>
      )}
      </section>
      {goalChoices.length > 0 && (
        <section className="card" aria-labelledby="goal-link-heading">
          <h2 id="goal-link-heading" className="card__title">
            <Target size={18} aria-hidden="true" /> Count toward a goal
          </h2>
          <div className="plan-row__inputs">
            <Select ariaLabel="Goal" value={goalId} options={goalChoices.map((g) => ({ value: g.id, label: g.name }))} onChange={setGoalId} placeholder="Choose a goal" testId="tx-goal-select" />
            <button type="button" className="button button--ghost button--small" disabled={!chosenGoal} onClick={() => setGoalOpen(true)} data-testid="tx-goal-link">
              Link
            </button>
          </div>
        </section>
      )}
      {card && <CardPaymentModal isOpen={payOpen} card={card} previous={item} onClose={() => setPayOpen(false)} />}
      <ContributionModal isOpen={goalOpen} goal={chosenGoal} transaction={item} onClose={() => setGoalOpen(false)} />
      <ConfirmDialog
        isOpen={confirmOpen}
        title={`Delete this ${nameOf([item])}?`}
        description={deletionEffect([item])}
        confirmLabel="Delete"
        destructive
        onCancel={() => setConfirmOpen(false)}
        onConfirm={() => void remove()}
      />
    </div>
  );
}

export function EditTransactionPage({ id, goBack }: PageProps & { id: string }) {
  const { loading, item, error } = useTransaction(id);
  return (
    <div className="page">
      <PageHeader title="Edit transaction" onBack={goBack} />
      {!item ? (
        loading ? <SkeletonBlock height={320} /> : <EmptyState icon={<SearchX size={28} aria-hidden="true" />} title="Transaction not found" message={error ?? 'It may have been deleted.'} />
      ) : (
        <section className="card card--bill">
          <CardArt kind="bill" />
          <EditForm item={item} onDone={goBack} />
        </section>
      )}
    </div>
  );
}


function EditForm({ item, onDone }: { item: NonNullable<ReturnType<typeof useTransaction>['item']>; onDone: () => void }) {
  return (
    <TransactionForm
      key={`${item.id}-${item.version}`}
      item={item}
      onSaved={(message) => {
        showToast(message);
        onDone();
      }}
      onCancel={onDone}
    />
  );
}
