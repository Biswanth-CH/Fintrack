import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { ChevronDown, CreditCard, HandCoins, Pencil, Plus, ReceiptText } from 'lucide-react';
import { EmptyNote } from '../components/EmptyNote';
import { EmptyState } from '../components/EmptyState';
import { CardBillNote, DueText } from '../components/finance/CardBillNote';
import { CardArt } from '../components/finance/CardArt';
import { CardHead } from '../components/finance/CardHead';
import { CardPaymentModal } from '../components/finance/CardPaymentModal';
import { CardTile } from '../components/finance/CardTile';
import { CustomCards, type CustomCard } from '../components/finance/CustomCards';
import { EditCardModal } from '../components/finance/EditCardModal';
import { Facts, type Fact } from '../components/finance/Facts';
import { PageHeader } from '../components/finance/PageHeader';
import { TransactionRow } from '../components/finance/TransactionRow';
import { SwipeHint } from '../components/SwipeHint';
import { SwipeRow } from '../components/motion/SwipeRow';
import { SkeletonRows } from '../components/ui/Skeleton';
import { SkeletonHandoff } from '../components/ui/SkeletonHandoff';
import { formatPercent, shareBasisPoints, sumInCurrency } from '../domain/plans';
import { useCardBills } from '../hooks/useCardBills';
import { useCards } from '../hooks/useCards';
import { useCardMorph } from '../hooks/useCardMorph';
import { useMonthCardSpend } from '../hooks/useMonthCardSpend';
import { useCloudQuery } from '../hooks/useCloudQuery';
import { recentForAccounts } from '../services/cloud/transactionService';
import { useFinance } from '../store/financeStore';
import { useBalanceText } from '../hooks/useBalanceText';
import { formatMoney } from '../utils/money';
import { glideHeight, lookNow, type Before } from '../utils/turn';
import type { PageProps } from './pageProps';

/** All cards together. A tap anywhere on it shows the limit and what is available, and the next one hides them. */
function Overview({ top, first, rest, children }: { top: (title: ReactNode) => ReactNode; first: Fact[]; rest: Fact[]; children?: ReactNode }) {
  const [open, setOpen] = useState(false);
  const morph = useCardMorph<HTMLElement>('section:cards');
  const before = useRef<Before | null>(null);
  useLayoutEffect(() => {
    if (before.current && morph.current) glideHeight(morph.current, before.current);
    before.current = null;
  }, [open, morph]);
  const toggle = () => {
    before.current = lookNow(morph.current);
    setOpen(!open);
  };
  return (
    <section ref={morph} className="card summary card--credit" aria-label="All cards" data-testid="cards-overview">
      <CardArt kind="credit" />
      {top(
        <button type="button" className="card-link" aria-expanded={open} onClick={toggle} data-testid="cards-more">
          To pay this month
        </button>,
      )}
      <Facts items={open ? [...first, ...rest] : first} />
      {children}
      <ChevronDown size={18} aria-hidden="true" className={`card__chevron chevron${open ? ' is-open' : ''}`} />
    </section>
  );
}

/** Credit card dashboard: totals in the base currency, each card's utilisation, purchases and payments. */
export function CardsPage({ navigate, goBack }: PageProps) {
  const cards = useCards();
  const spend = useMonthCardSpend(cards);
  const bills = useCardBills(cards);
  const [editing, setEditing] = useState(false);
  const [target, setTarget] = useState<{ id: string; action: 'pay' | 'edit' | null } | null>(null);
  const chosen = cards.find((c) => c.account.id === target?.id);
  const close = () => setTarget((t) => t && { ...t, action: null });
  const base = useFinance((s) => s.profile?.baseCurrency ?? 'INR');
  const rates = useFinance((s) => s.rates);
  const cardIds = cards.map((c) => c.account.id);
  const { balance } = useBalanceText();
  const key = cardIds.join(',');
  const activity = useCloudQuery(key ? `card-activity:${key}` : null, async () => {
    const items = await recentForAccounts(cardIds, 20);
    return { purchases: items.filter((t) => t.kind === 'expense').slice(0, 8), payments: items.filter((t) => t.kind === 'card_payment').slice(0, 8) };
  });
  const purchases = { loading: activity.loading, data: activity.data?.purchases };
  const payments = { loading: activity.loading, data: activity.data?.payments };

  const limit = sumInCurrency(cards.map((c) => ({ totalMinor: c.summary.limitMinor, currency: c.account.currency })), base, rates.quotes);
  const owed = sumInCurrency(cards.map((c) => ({ totalMinor: Math.max(0, c.summary.outstandingMinor), currency: c.account.currency })), base, rates.quotes);
  const available = sumInCurrency(cards.map((c) => ({ totalMinor: c.summary.availableMinor, currency: c.account.currency })), base, rates.quotes);
  const missing = [...new Set([...limit.missingCurrencies, ...owed.missingCurrencies])];

  const sections: CustomCard[] = [
    {
      id: 'cards.total',
      title: 'All cards',
      content: (
        <Overview
          top={(title) => (
            <>
              <CardHead
                highlight={bills.total.totalMinor > 0}
                title={title}
                value={bills.loading ? '…' : bills.perCard.size === 0 && bills.unknown.length > 0 ? 'Not known' : formatMoney(bills.total.totalMinor, base)}
                sub={bills.next && <DueText bill={bills.next} />}
                note={`${formatPercent(shareBasisPoints(owed.totalMinor, limit.totalMinor))} of limit used`}
              />
              <CardBillNote bills={bills} />
            </>
          )}
          first={[
            { label: 'Spent this month', value: formatMoney(spend.total.totalMinor, base) },
            { label: 'Outstanding', value: formatMoney(owed.totalMinor, base), tone: owed.totalMinor > 0 ? 'expense' : undefined },
          ]}
          rest={[
            { label: 'Available credit', value: balance(available.totalMinor, base) },
            { label: 'Total limit', value: formatMoney(limit.totalMinor, base) },
          ]}
        >
          {missing.length > 0 && <p className="metric__note">{missing.join(', ')} cards not in the total (no exchange rate).</p>}
        </Overview>
      ),
    },
    ...cards.map((card) => ({
      id: `card:${card.account.id}`,
      title: card.account.name,
      content: (
        <SwipeRow
          className="swipe-row--card"
          testId="card-swipe"
          actions={[
            ...(card.summary.outstandingMinor > 0 ? [{ label: 'Pay', icon: HandCoins, tone: 'positive' as const, onPress: () => setTarget({ id: card.account.id, action: 'pay' }) }] : []),
            { label: 'Edit', icon: Pencil, tone: 'brand', onPress: () => setTarget({ id: card.account.id, action: 'edit' }) },
          ]}
        >
          <CardTile card={card} loading={bills.loading} due={bills.perCard.get(card.account.id)} spentMinor={spend.perCard.get(card.account.id) ?? 0} onOpen={() => navigate({ name: 'card', id: card.account.id })} />
        </SwipeRow>
      ),
    })),
    {
      id: 'cards.purchases',
      title: 'Recent purchases',
      content: (
        <section className="card">
          <h2 className="card__title">Recent purchases</h2>
          <SkeletonHandoff loading={purchases.loading} skeleton={<SkeletonRows rows={3} />}>
            {purchases.data?.length === 0 && <EmptyNote icon={ReceiptText} text="No card purchases yet" />}
            <div className="list cascade">
              {purchases.data?.map((item) => (
                <TransactionRow key={item.id} item={item} onOpen={() => navigate({ name: 'transaction', id: item.id })} />
              ))}
            </div>
          </SkeletonHandoff>
        </section>
      ),
    },
    {
      id: 'cards.payments',
      title: 'Recent payments',
      content: (
        <section className="card">
          <h2 className="card__title">Recent payments</h2>
          <SkeletonHandoff loading={payments.loading} skeleton={<SkeletonRows rows={3} />}>
            {payments.data?.length === 0 && <EmptyNote icon={HandCoins} text="No payments yet" />}
            <div className="list cascade">
              {payments.data?.map((item) => (
                <TransactionRow key={item.id} item={item} onOpen={() => navigate({ name: 'transaction', id: item.id })} />
              ))}
            </div>
          </SkeletonHandoff>
        </section>
      ),
    },
  ];

  return (
    <div className="page">
      <PageHeader
        title="Credit cards"
        onBack={goBack}
        onRearrange={cards.length > 0 && !editing ? () => setEditing(true) : undefined}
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
            message="Add a card to track what you owe."
            action={
              <button type="button" className="button button--primary" onClick={() => navigate({ name: 'card-new' })}>
                <Plus size={18} aria-hidden="true" /> Add card
              </button>
            }
          />
        </section>
      ) : (
        <div className="hinted">
          {!editing && <SwipeHint on="card" />}
          <CustomCards screen="cards" cards={sections} editing={editing} onDone={() => setEditing(false)} />
        </div>
      )}
      {chosen && (
        <>
          <CardPaymentModal isOpen={target?.action === 'pay'} card={chosen} onClose={close} />
          <EditCardModal isOpen={target?.action === 'edit'} card={chosen} onClose={close} />
        </>
      )}
    </div>
  );
}
