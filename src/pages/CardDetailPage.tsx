import { useState } from 'react';
import { CreditCard, HandCoins, Pencil, ReceiptText, Trash2 } from 'lucide-react';
import { EmptyNote } from '../components/EmptyNote';
import { EmptyState } from '../components/EmptyState';
import { BankCard } from '../components/finance/BankCard';
import { removalBlock, RemoveAccountDialog } from '../components/finance/AccountModals';
import { CardPaymentModal } from '../components/finance/CardPaymentModal';
import { cardStatusText, limitTone } from '../components/finance/CardTile';
import { EditCardModal } from '../components/finance/EditCardModal';
import { CardDuePanel } from '../components/finance/CardDuePanel';
import { Facts } from '../components/finance/Facts';
import { CustomCards } from '../components/finance/CustomCards';
import { PageHeader } from '../components/finance/PageHeader';
import { ProgressBar } from '../components/finance/ProgressBar';
import { TransactionRow } from '../components/finance/TransactionRow';
import { AnimatedNumber } from '../components/ui/AnimatedNumber';
import { SkeletonBlock, SkeletonRows } from '../components/ui/Skeleton';
import { SkeletonHandoff } from '../components/ui/SkeletonHandoff';
import { formatPercent } from '../domain/plans';
import { useCardMorph } from '../hooks/useCardMorph';
import { useCardBills } from '../hooks/useCardBills';
import { useCards } from '../hooks/useCards';
import { useMonthCardSpend } from '../hooks/useMonthCardSpend';
import { useRecentForAccount } from '../hooks/useRecentForAccount';
import { useFinance } from '../store/financeStore';
import { showToast } from '../store/toastStore';
import { useBalanceText } from '../hooks/useBalanceText';
import { formatMoney } from '../utils/money';
import type { PageProps } from './pageProps';

export function CardDetailPage({ id, navigate, goBack }: PageProps & { id: string }) {
  const cards = useCards(true);
  const card = cards.find((c) => c.account.id === id);
  const spend = useMonthCardSpend(cards);
  const status = useFinance((s) => s.status);
  const { items, error } = useRecentForAccount(id, 30);
  const [open, setOpen] = useState<'pay' | 'edit' | 'remove' | null>(null);
  const [editing, setEditing] = useState(false);
  const bills = useCardBills(cards);
  const due = bills.perCard.get(id);
  const { balance } = useBalanceText();
  const heroRef = useCardMorph<HTMLElement>(`card:${id}`);
  const close = () => setOpen(null);

  if (!card) {
    return (
      <div className="page">
        <PageHeader title="Credit card" onBack={goBack} />
        {status === 'loading' ? <SkeletonBlock height={120} /> : <EmptyState icon={<CreditCard size={28} aria-hidden="true" />} title="Card not found" message="It may have been removed on another device." />}
      </div>
    );
  }
  const { account, details, summary } = card;
  const c = account.currency;
  const archived = account.archivedAt !== null;
  const blocked = removalBlock(account);
  const purchases = items?.filter((t) => t.kind === 'expense') ?? null;
  const payments = items?.filter((t) => t.kind === 'card_payment') ?? null;
  const others = items?.filter((t) => t.kind !== 'expense' && t.kind !== 'card_payment') ?? null;

  const section = (title: string, list: typeof items, empty: string) => (
    <section className="card">
      <h2 className="card__title">{title}</h2>
      {error && <p className="inline-alert">{error}</p>}
      <SkeletonHandoff loading={!list && !error} skeleton={<SkeletonRows rows={3} />}>
        {list && list.length === 0 && <EmptyNote icon={title === 'Payments' ? HandCoins : ReceiptText} text={empty} />}
        <div className="list cascade">
          {list?.map((item) => (
            <TransactionRow key={item.id} item={item} onOpen={() => navigate({ name: 'transaction', id: item.id })} />
          ))}
        </div>
      </SkeletonHandoff>
    </section>
  );

  return (
    <div className="page">
      <PageHeader detail title={account.name} onBack={goBack} onRearrange={editing ? undefined : () => setEditing(true)} />
      <CustomCards
        screen="card"
        editing={editing}
        onDone={() => setEditing(false)}
        cards={[
          {
            id: 'summary',
            title: 'Outstanding',
            content: (
              <section ref={heroRef} className="card account-hero">
                <BankCard account={account} label="Available credit" value={balance(summary.availableMinor, c)} large />
                <CardDuePanel card={card} due={due} loading={bills.loading} note={(archived || summary.status === 'over_limit' || summary.status === 'credit') && <span className={`status-pill status-pill--${summary.status}`}>{archived ? 'Removed' : cardStatusText(summary.status, summary.nextDueOn)}</span>} />
                <ProgressBar basisPoints={summary.utilizationBasisPoints} tone={limitTone(card)} label="Limit used" />
                <Facts
                  items={[
                    { label: 'Outstanding', value: <AnimatedNumber value={formatMoney(summary.outstandingMinor, c)} data-testid="card-outstanding-value" /> },
                    { label: 'Spent this month', value: formatMoney(spend.perCard.get(id) ?? 0, c) },
                    { label: 'Limit used', value: `${formatPercent(summary.utilizationBasisPoints)} of ${formatMoney(summary.limitMinor, c)}` },
                    { label: 'Statement day', value: details?.statementDay ? `Day ${details.statementDay}` : 'Not set' },
                    { label: 'Payment due', value: details?.dueDay ? `Day ${details.dueDay}` : 'Not set' },
                  ]}
                />
                {details?.notes && <p className="card__text">{details.notes}</p>}
                {!archived && (
                  <div className="action-row">
                    <button type="button" className="button button--primary button--small" onClick={() => setOpen('pay')} disabled={summary.outstandingMinor <= 0} aria-label="Pay: record a payment" data-testid="pay-card">
                      <HandCoins size={16} aria-hidden="true" /> Pay
                    </button>
                    <button type="button" className="button button--ghost button--small" onClick={() => setOpen('edit')} data-testid="edit-card">
                      <Pencil size={16} aria-hidden="true" /> Edit
                    </button>
                  </div>
                )}
              </section>
            ),
          },
          { id: 'purchases', title: 'Purchases', content: section('Purchases', purchases, 'No purchases yet') },
          { id: 'payments', title: 'Payments', content: section('Payments', payments, 'No payments yet') },
          ...(others && others.length > 0 ? [{ id: 'other', title: 'Other activity', content: section('Other activity', others, '') }] : []),
        ]}
      />

      {!archived && (
        <section className="card settings-list">
          <button type="button" className="settings-row settings-row--danger" onClick={() => (blocked ? showToast(blocked, 'info') : setOpen('remove'))} aria-disabled={blocked !== null} data-testid="remove-card">
            <Trash2 size={18} aria-hidden="true" />
            <span className="settings-row__label">
              Remove card
              {blocked && <span className="settings-row__hint">{blocked}</span>}
            </span>
          </button>
        </section>
      )}

      <CardPaymentModal isOpen={open === 'pay'} card={card} onClose={close} />
      <EditCardModal card={card} isOpen={open === 'edit'} onClose={close} />
      <RemoveAccountDialog account={account} isOpen={open === 'remove'} onClose={close} onRemoved={goBack} />
    </div>
  );
}
