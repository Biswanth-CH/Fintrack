import { useState } from 'react';
import { CreditCard, HandCoins, Pencil, Trash2 } from 'lucide-react';
import { EmptyState } from '../components/EmptyState';
import { removalBlock, RemoveAccountDialog } from '../components/finance/AccountModals';
import { CardPaymentModal } from '../components/finance/CardPaymentModal';
import { cardStatusText, limitTone } from '../components/finance/CardTile';
import { EditCardModal } from '../components/finance/EditCardModal';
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
  const due = useCardBills(cards).perCard.get(id);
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
        {list && list.length === 0 && <p className="card__text">{empty}</p>}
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
      <PageHeader title={account.name} onBack={goBack} onRearrange={editing ? undefined : () => setEditing(true)} />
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
                <span className="account-row__icon account-row__icon--credit_card">
                  <CreditCard size={22} aria-hidden="true" />
                </span>
                <span className={`status-pill status-pill--${summary.status}`}>{archived ? 'Removed' : cardStatusText(summary.status, summary.nextDueOn)}</span>
                <span className="metric__label">Outstanding</span>
                <AnimatedNumber className="account-hero__balance" value={formatMoney(summary.outstandingMinor, c)} data-testid="card-outstanding-value" />
                <ProgressBar basisPoints={summary.utilizationBasisPoints} tone={limitTone(card)} label="Limit used" />
                <Facts
                  items={[
                    due && { label: 'To pay this month', value: formatMoney(due.toPayMinor, c) },
                    { label: 'Monthly spending', value: formatMoney(spend.perCard.get(id) ?? 0, c) },
                    { label: 'Available credit', value: formatMoney(summary.availableMinor, c) },
                    { label: 'Credit limit', value: formatMoney(summary.limitMinor, c) },
                    { label: 'Limit used', value: formatPercent(summary.utilizationBasisPoints) },
                    { label: 'Statement day', value: details?.statementDay ? `Day ${details.statementDay}` : 'Not set' },
                    { label: 'Payment due', value: details?.dueDay ? `Day ${details.dueDay}` : 'Not set' },
                    { label: 'Currency', value: c },
                  ]}
                />
                {details?.notes && <p className="card__text">{details.notes}</p>}
                {!archived && (
                  <div className="action-row">
                    <button type="button" className="button button--primary button--small" onClick={() => setOpen('pay')} disabled={summary.outstandingMinor <= 0} data-testid="pay-card">
                      <HandCoins size={16} aria-hidden="true" /> Record payment
                    </button>
                    <button type="button" className="button button--ghost button--small" onClick={() => setOpen('edit')} data-testid="edit-card">
                      <Pencil size={16} aria-hidden="true" /> Edit
                    </button>
                  </div>
                )}
              </section>
            ),
          },
          { id: 'purchases', title: 'Purchases', content: section('Purchases', purchases, 'No purchases yet.') },
          { id: 'payments', title: 'Payments', content: section('Payments', payments, 'No payments yet.') },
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
