import { useMemo, useState } from 'react';
import { ArrowDownLeft, ArrowUpRight, ChevronRight, EyeOff, HandCoins, LayoutGrid, Plus, RefreshCw, Shapes } from 'lucide-react';
import { EmptyState } from '../components/EmptyState';
import { BalanceSummary } from '../components/finance/BalanceSummary';
import { CardBillNote } from '../components/finance/CardBillNote';
import { CardPaymentModal } from '../components/finance/CardPaymentModal';
import { CustomCards, type CustomCard } from '../components/finance/CustomCards';
import { Facts } from '../components/finance/Facts';
import { formatDay } from '../components/finance/format';
import { GoalModal } from '../components/finance/GoalModal';
import { ProgressBar } from '../components/finance/ProgressBar';
import { Ring } from '../components/finance/Ring';
import { startNewAs } from '../components/finance/TransactionForm';
import { SwipeRow, type SwipeAction } from '../components/motion/SwipeRow';
import { SkeletonScreen } from '../components/ui/Skeleton';
import { SkeletonHandoff } from '../components/ui/SkeletonHandoff';
import { todayKey, totalInBase } from '../domain/ledger';
import { toggleId } from '../domain/uiPreferences';
import { formatPercent, goalsOverview, recurringOverview, shareBasisPoints, sumInCurrency } from '../domain/plans';
import { useBudgets } from '../hooks/useBudgets';
import { useCardBills } from '../hooks/useCardBills';
import { useCardMorph } from '../hooks/useCardMorph';
import { useCards } from '../hooks/useCards';
import { useMonthCardSpend } from '../hooks/useMonthCardSpend';
import { refreshFinance, useFinance } from '../store/financeStore';
import { showToast } from '../store/toastStore';
import { updateUiPreferences } from '../store/uiPreferencesStore';
import type { Route } from '../types/routes';
import { formatMoney } from '../utils/money';
import type { PageProps } from './pageProps';

export function HomePage(props: PageProps) {
  const status = useFinance((s) => s.status);
  const error = useFinance((s) => s.error);
  if (status === 'error') {
    return (
      <div className="page">
        <section className="card">
          <EmptyState
            icon={<RefreshCw size={28} aria-hidden="true" />}
            title="Couldn’t load your data"
            message={error ?? 'Something went wrong.'}
            action={
              <button type="button" className="button button--primary" onClick={() => void refreshFinance({ force: true })}>
                Try again
              </button>
            }
          />
        </section>
      </div>
    );
  }
  const loading = status !== 'ready';
  return (
    <SkeletonHandoff loading={loading} skeleton={<SkeletonScreen variant="dashboard" label="Loading your finances…" />}>
      {!loading && <HomeContent {...props} />}
    </SkeletonHandoff>
  );
}

/** A Home card's title is its button, and the button covers the whole card: tap anywhere, or Tab and Enter. */
function CardLink({ title, onOpen, testId }: { title: string; onOpen: () => void; testId: string }) {
  return (
    <button type="button" className="card-link" onClick={onOpen} data-testid={testId}>
      {title}
    </button>
  );
}

const Chevron = () => <ChevronRight size={18} aria-hidden="true" className="account-row__chevron" />;

function SummaryHeader(props: { title: string; onOpen: () => void; testId: string }) {
  return (
    <div className="card__header">
      <h2 className="card__title">
        <CardLink {...props} />
      </h2>
      <Chevron />
    </div>
  );
}

function hideAction(id: string, title: string): SwipeAction {
  return {
    label: 'Hide',
    name: `Hide ${title} from Home`,
    icon: EyeOff,
    onPress: () => {
      updateUiPreferences((p) => ({ home: { ...p.home, hidden: toggleId(p.home.hidden, id, true) } }));
      showToast(`${title} hidden. Edit Home brings it back.`, 'info');
    },
  };
}

const addAction = (name: string, onPress: () => void): SwipeAction => ({ label: 'Add', name, icon: Plus, tone: 'brand', onPress });

function CardsSummary({ onOpen, onAdd }: { onOpen: () => void; onAdd: () => void }) {
  const cards = useCards();
  const { base, total } = useMonthCardSpend(cards);
  const rates = useFinance((s) => s.rates);
  const bills = useCardBills(cards);
  const owed = sumInCurrency(cards.map((c) => ({ totalMinor: Math.max(0, c.summary.outstandingMinor), currency: c.account.currency })), base, rates.quotes);
  const missing = [...new Set([...owed.missingCurrencies, ...total.missingCurrencies])];
  const [paying, setPaying] = useState(false);
  // Pay is for the card whose bill is due first.
  const payable = bills.next ? cards.find((c) => bills.perCard.get(c.account.id) === bills.next) : undefined;
  const [payId, setPayId] = useState<string | null>(null);
  const payCard = cards.find((c) => c.account.id === payId);
  // No card's bill can be worked out: lead with what is known instead.
  const noBill = !bills.loading && bills.perCard.size === 0 && bills.unknown.length > 0;
  const ref = useCardMorph<HTMLElement>('section:cards');
  return (
    <>
      <SwipeRow
        className="swipe-row--card"
        testId="home-cards-swipe"
        actions={[
          ...(payable ? [{ label: 'Pay', name: `Record a payment for ${payable.account.name}`, icon: HandCoins, tone: 'brand' as const, onPress: () => (setPayId(payable.account.id), setPaying(true)) }] : []),
          { ...addAction('Add a credit card', onAdd), tone: payable ? 'neutral' : 'brand' },
          hideAction('cards', 'Credit cards'),
        ]}
      >
        <section ref={ref} className="card summary" data-testid="home-cards">
          <SummaryHeader title="Credit cards" onOpen={onOpen} testId="open-cards" />
          {cards.length === 0 ? (
            <p className="card__text">No credit cards yet.</p>
          ) : (
            <>
              <span className="metric__label">{noBill ? 'Outstanding' : 'To pay this month'}</span>
              <span className="summary__value" data-testid="cards-to-pay">
                {noBill ? formatMoney(owed.totalMinor, base) : bills.loading ? '…' : formatMoney(bills.total.totalMinor, base)}
              </span>
              <CardBillNote bills={bills} />
              <Facts
                items={[
                  !noBill && { label: 'Outstanding', value: formatMoney(owed.totalMinor, base) },
                  { label: 'Spent this month', value: formatMoney(total.totalMinor, base) },
                ]}
              />
              {missing.length > 0 && <span className="metric__note">{missing.join(', ')} not converted (no rate)</span>}
            </>
          )}
        </section>
      </SwipeRow>
      {payCard && <CardPaymentModal isOpen={paying} card={payCard} onClose={() => setPaying(false)} />}
    </>
  );
}

function GoalsSummary({ onOpen }: { onOpen: () => void }) {
  const goals = useFinance((s) => s.goals);
  const base = useFinance((s) => s.profile?.baseCurrency ?? 'INR');
  const rates = useFinance((s) => s.rates);
  const overview = useMemo(() => goalsOverview(goals, base, rates.quotes), [goals, base, rates]);
  const [adding, setAdding] = useState(false);
  const ref = useCardMorph<HTMLElement>('section:goals');
  return (
    <>
      <SwipeRow className="swipe-row--card" testId="home-goals-swipe" stacked actions={[addAction('Add a savings goal', () => setAdding(true)), hideAction('goals', 'Savings goals')]}>
        <section ref={ref} className="card summary" data-testid="home-goals">
          <SummaryHeader title="Savings goals" onOpen={onOpen} testId="open-goals" />
          {goals.length === 0 ? (
            <p className="card__text">No goals yet.</p>
          ) : (
            <div className="summary__split">
              <Ring basisPoints={overview.percentBasisPoints} label={`${formatPercent(overview.percentBasisPoints)} of all goals saved`} />
              <div className="summary__text">
                <span className="metric__label">Saved so far</span>
                <span className="summary__value">{formatMoney(overview.savedMinor, base)}</span>
                <span className="summary__meta">of {formatMoney(overview.targetMinor, base)}</span>
                <span className="summary__meta">
                  {goals.length} goal{goals.length === 1 ? '' : 's'}
                  {overview.achieved > 0 && `, ${overview.achieved} reached`}
                </span>
                {overview.missingCurrencies.length > 0 && <span className="metric__note">{overview.missingCurrencies.join(', ')} not converted (no rate)</span>}
              </div>
            </div>
          )}
        </section>
      </SwipeRow>
      <GoalModal isOpen={adding} goal={null} onClose={() => setAdding(false)} />
    </>
  );
}

function RecurringSummary({ onOpen, onAdd }: { onOpen: () => void; onAdd: () => void }) {
  const schedules = useFinance((s) => s.schedules);
  const today = todayKey();
  const { next, incomeCount, paymentCount } = useMemo(() => recurringOverview(schedules), [schedules]);
  const ref = useCardMorph<HTMLElement>('section:recurring');
  return (
    <SwipeRow className="swipe-row--card" testId="home-recurring-swipe" stacked actions={[addAction('Add an automatic payment', onAdd), hideAction('recurring', 'Recurring')]}>
      <section ref={ref} className="card summary" data-testid="home-recurring">
        <SummaryHeader title="Recurring" onOpen={onOpen} testId="open-recurring" />
        {incomeCount + paymentCount === 0 ? (
          <p className="card__text">No recurring income or automatic payments.</p>
        ) : (
          <>
            {next?.nextRunOn && (
              <>
                <span className="metric__label">Next: {formatDay(next.nextRunOn, today)}</span>
                <span className={`summary__value amount--${next.kind === 'income' ? 'income' : 'expense'}`}>
                  {next.kind === 'income' ? '+' : '−'}
                  {formatMoney(next.amountMinor, next.currency)}
                </span>
                <span className="summary__meta">{next.name}</span>
              </>
            )}
            <span className="summary__meta">{incomeCount} recurring income</span>
            <span className="summary__meta">
              {paymentCount} automatic payment{paymentCount === 1 ? '' : 's'}
            </span>
          </>
        )}
      </section>
    </SwipeRow>
  );
}

function BudgetSummary({ onOpen, onCategories }: { onOpen: () => void; onCategories: () => void }) {
  const { lines, overview, base } = useBudgets();
  const budgeted = lines.filter((line) => line.budget !== null);
  const over = budgeted.filter((line) => line.status === 'over').length;
  const near = budgeted.filter((line) => line.status === 'near').length;
  const used = shareBasisPoints(overview.spentMinor, overview.allocatedMinor);
  const left = overview.remainingMinor;
  const ref = useCardMorph<HTMLElement>('section:budgets');
  return (
    <SwipeRow className="swipe-row--card" testId="home-budget-swipe" actions={[
        { label: 'Categories', name: 'Edit categories', icon: Shapes, tone: 'brand', onPress: onCategories },
        hideAction('budget', 'Budgets'),
      ]}>
      <section ref={ref} className="card summary" data-testid="home-budget">
        <SummaryHeader title="Budgets" onOpen={onOpen} testId="open-budgets" />
        {budgeted.length === 0 ? (
          <p className="card__text">No budgets yet. Set a monthly limit for a category.</p>
        ) : (
          <>
            <span className="metric__label">{left < 0 ? 'Over budget by' : 'Left this month'}</span>
            <span className={`summary__value${left < 0 ? ' amount--expense' : ''}`}>{formatMoney(Math.abs(left), base)}</span>
            <ProgressBar basisPoints={used} tone={left < 0 ? 'over' : used >= 8000 ? 'near' : 'ok'} label={`${formatPercent(used)} of all budgets used`} />
            <span className="summary__meta">
              {formatMoney(overview.spentMinor, base)} of {formatMoney(overview.allocatedMinor, base)} used
            </span>
            {over > 0 ? (
              <span className="summary__meta amount--expense">
                {over} {over === 1 ? 'category is' : 'categories are'} over the limit
              </span>
            ) : (
              near > 0 && <span className="summary__meta">{near === 1 ? '1 category is' : `${near} categories are`} close to the limit</span>
            )}
          </>
        )}
      </section>
    </SwipeRow>
  );
}

function MonthSummary({ onOpen, onAdd }: { onOpen: (view: 'income' | 'expense') => void; onAdd: (kind: 'income' | 'expense') => void }) {
  const monthTotals = useFinance((s) => s.monthTotals);
  const rates = useFinance((s) => s.rates);
  const base = useFinance((s) => s.profile?.baseCurrency ?? 'INR');
  const monthName = new Date().toLocaleDateString(undefined, { month: 'long' });
  const sum = (kind: 'income' | 'expense') => totalInBase(monthTotals.filter((t) => t.kind === kind).map((t) => ({ amountMinor: t.totalMinor, currency: t.currency })), base, rates.quotes);
  return (
    <div className="metric-grid">
      {(['income', 'expense'] as const).map((kind) => {
        const total = sum(kind);
        const Icon = kind === 'income' ? ArrowDownLeft : ArrowUpRight;
        return (
          <SwipeRow key={kind} className="swipe-row--card" stacked testId={`month-${kind}-swipe`} actions={[addAction(kind === 'income' ? 'Add income' : 'Add an expense', () => onAdd(kind)), hideAction('month', 'Income and spending')]}>
            <button type="button" className={`card metric metric--${kind}`} onClick={() => onOpen(kind)} data-testid={`month-${kind}`}>
              <span className="metric__label">
                <Icon size={16} aria-hidden="true" /> {kind === 'income' ? 'Income' : 'Spent'}
              </span>
              <span className={`metric__value amount--${kind}`}>{total.hasValue ? formatMoney(total.totalMinor, base) : '—'}</span>
              <span className="metric__sub">{monthName}</span>
              {total.missingCurrencies.length > 0 && (
                <span className="metric__note">
                  {total.hasValue ? '+ ' : ''}
                  {total.missingCurrencies.join(', ')} not converted (no rate)
                </span>
              )}
            </button>
          </SwipeRow>
        );
      })}
    </div>
  );
}

function BalanceCard({ onOpen, onAdd }: { onOpen: () => void; onAdd: () => void }) {
  const accounts = useFinance((s) => s.accounts);
  const rates = useFinance((s) => s.rates);
  const base = useFinance((s) => s.profile?.baseCurrency ?? 'INR');
  const ref = useCardMorph<HTMLElement>('section:accounts');
  return (
    <SwipeRow className="swipe-row--card" testId="home-balance-swipe" actions={[addAction('Add an account', onAdd), hideAction('balance', 'Total balance')]}>
      <section ref={ref} className="card card--hero">
        <BalanceSummary accounts={accounts} baseCurrency={base} rates={rates} label={<CardLink title="Total balance" onOpen={onOpen} testId="open-accounts" />} action={<Chevron />} />
      </section>
    </SwipeRow>
  );
}

/** Home: a few short summaries. Tap one for its screen, swipe it for quick actions; in the person's own order. */
function HomeContent({ navigate }: PageProps) {
  const firstName = useFinance((s) => s.profile?.fullName.split(' ')[0] ?? '');
  const [editing, setEditing] = useState(false);
  const open = (route: Route) => () => navigate(route);
  const userId = useFinance((s) => s.userId);
  const addAs = (kind: 'income' | 'expense') => {
    startNewAs(userId, kind);
    navigate({ name: 'add' });
  };
  const cards: CustomCard[] = [
    { id: 'balance', title: 'Total balance', content: <BalanceCard onOpen={open({ name: 'accounts' })} onAdd={open({ name: 'account-new' })} /> },
    { id: 'month', title: 'Income and spending', content: <MonthSummary onOpen={(view) => navigate({ name: 'analytics', view })} onAdd={addAs} /> },
    { id: 'budget', title: 'Budgets', content: <BudgetSummary onOpen={open({ name: 'budgets' })} onCategories={open({ name: 'categories' })} /> },
    { id: 'cards', title: 'Credit cards', content: <CardsSummary onOpen={open({ name: 'cards' })} onAdd={open({ name: 'card-new' })} /> },
    { id: 'goals', title: 'Savings goals', half: true, content: <GoalsSummary onOpen={open({ name: 'goals' })} /> },
    { id: 'recurring', title: 'Recurring', half: true, content: <RecurringSummary onOpen={open({ name: 'recurring' })} onAdd={open({ name: 'schedule-new', kind: 'expense' })} /> },
  ];
  return (
    <div className="page">
      <div className="home-head">
        <p className="greeting">{firstName ? `Hi, ${firstName}` : 'Welcome'}</p>
        {!editing && (
          <button type="button" className="link-button" onClick={() => setEditing(true)} data-testid="edit-home">
            <LayoutGrid size={16} aria-hidden="true" /> Edit Home
          </button>
        )}
      </div>
      <CustomCards screen="home" cards={cards} editing={editing} onDone={() => setEditing(false)} />
    </div>
  );
}
