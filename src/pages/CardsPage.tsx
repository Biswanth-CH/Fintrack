import { CreditCard, Plus } from 'lucide-react';
import { EmptyState } from '../components/EmptyState';
import { CardTile } from '../components/finance/CardTile';
import { PageHeader } from '../components/finance/PageHeader';
import { TransactionRow } from '../components/finance/TransactionRow';
import { SkeletonBlock } from '../components/ui/Skeleton';
import { formatPercent, shareBasisPoints, sumInCurrency } from '../domain/plans';
import { useCards } from '../hooks/useCards';
import { useCloudQuery } from '../hooks/useCloudQuery';
import { recentTransactions } from '../services/cloud/transactionService';
import { useFinance } from '../store/financeStore';
import { formatMoney } from '../utils/money';
import type { PageProps } from './pageProps';

/** Credit card dashboard: totals in the base currency, each card's utilisation, purchases and payments. */
export function CardsPage({ navigate, goBack }: PageProps) {
  const cards = useCards();
  const base = useFinance((s) => s.profile?.baseCurrency ?? 'INR');
  const rates = useFinance((s) => s.rates);
  const cardIds = cards.map((c) => c.account.id);
  const key = cardIds.join(',');
  const activity = useCloudQuery(key ? `card-activity:${key}` : null, async () => {
    const lists = await Promise.all(cardIds.map((id) => recentTransactions(20, id)));
    const unique = [...new Map(lists.flat().map((t) => [t.id, t])).values()].sort((a, b) => b.occurredOn.localeCompare(a.occurredOn) || b.createdAt.localeCompare(a.createdAt));
    return { purchases: unique.filter((t) => t.kind === 'expense').slice(0, 8), payments: unique.filter((t) => t.kind === 'card_payment').slice(0, 8) };
  });
  const purchases = { loading: activity.loading, data: activity.data?.purchases };
  const payments = { loading: activity.loading, data: activity.data?.payments };

  const limit = sumInCurrency(cards.map((c) => ({ totalMinor: c.summary.limitMinor, currency: c.account.currency })), base, rates.quotes);
  const owed = sumInCurrency(cards.map((c) => ({ totalMinor: Math.max(0, c.summary.outstandingMinor), currency: c.account.currency })), base, rates.quotes);
  const available = sumInCurrency(cards.map((c) => ({ totalMinor: c.summary.availableMinor, currency: c.account.currency })), base, rates.quotes);
  const missing = [...new Set([...limit.missingCurrencies, ...owed.missingCurrencies])];

  return (
    <div className="page">
      <PageHeader
        title="Credit cards"
        onBack={goBack}
        action={
          <button type="button" className="button button--primary button--small" onClick={() => navigate({ name: 'card-new' })} data-testid="add-card">
            <Plus size={18} aria-hidden="true" /> Add
          </button>
        }
      />
      {cards.length === 0 ? (
        <section className="card">
          <EmptyState
            icon={<CreditCard size={28} aria-hidden="true" />}
            title="No credit cards"
            message="Add a card to record purchases, payments and see what you owe."
            action={
              <button type="button" className="button button--primary" onClick={() => navigate({ name: 'card-new' })}>
                <Plus size={18} aria-hidden="true" /> Add credit card
              </button>
            }
          />
        </section>
      ) : (
        <>
          <section className="card budget-overview" aria-label="All cards" data-testid="cards-overview">
            <div className="budget-overview__item">
              <span className="metric__label">Total limit</span>
              <span className="budget-overview__value">{formatMoney(limit.totalMinor, base)}</span>
            </div>
            <div className="budget-overview__item">
              <span className="metric__label">Outstanding</span>
              <span className="budget-overview__value amount--expense">{formatMoney(owed.totalMinor, base)}</span>
            </div>
            <div className="budget-overview__item">
              <span className="metric__label">Available</span>
              <span className="budget-overview__value">{formatMoney(available.totalMinor, base)}</span>
            </div>
            <div className="budget-overview__item">
              <span className="metric__label">Utilisation</span>
              <span className="budget-overview__value">{formatPercent(shareBasisPoints(owed.totalMinor, limit.totalMinor))}</span>
            </div>
            {missing.length > 0 && <p className="metric__note budget-overview__note">{missing.join(', ')} cards not included in totals (no exchange rate).</p>}
          </section>
          <div className="goal-grid">
            {cards.map((card) => (
              <CardTile key={card.account.id} card={card} onOpen={() => navigate({ name: 'card', id: card.account.id })} />
            ))}
          </div>
          <section className="card">
            <h2 className="card__title">Recent purchases</h2>
            {purchases.loading && <SkeletonBlock height={56} />}
            {purchases.data?.length === 0 && <p className="card__text">No card purchases yet. Choose Credit Card as the payment method when adding an expense.</p>}
            <div className="list">
              {purchases.data?.map((item) => (
                <TransactionRow key={item.id} item={item} onOpen={() => navigate({ name: 'transaction', id: item.id })} />
              ))}
            </div>
          </section>
          <section className="card">
            <h2 className="card__title">Recent payments</h2>
            {payments.loading && <SkeletonBlock height={56} />}
            {payments.data?.length === 0 && <p className="card__text">No payments yet.</p>}
            <div className="list">
              {payments.data?.map((item) => (
                <TransactionRow key={item.id} item={item} onOpen={() => navigate({ name: 'transaction', id: item.id })} />
              ))}
            </div>
          </section>
        </>
      )}
    </div>
  );
}
