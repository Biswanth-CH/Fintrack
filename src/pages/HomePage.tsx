import { useMemo, useState } from 'react';
import { ChevronDown, CreditCard, Eye, EyeOff, HandCoins, LayoutGrid, PiggyBank, Plus, RefreshCw, Repeat, Shapes, Target, TrendingDown, TrendingUp } from 'lucide-react';
import { EmptyAction, EmptyNote } from '../components/EmptyNote';
import { EmptyState } from '../components/EmptyState';
import { BalanceSummary } from '../components/finance/BalanceSummary';
import { CardBillNote, DueText } from '../components/finance/CardBillNote';
import { CardPaymentModal } from '../components/finance/CardPaymentModal';
import { CustomCards, type CustomCard } from '../components/finance/CustomCards';
import { formatDay } from '../components/finance/format';
import { Facts } from '../components/finance/Facts';
import { CardHead } from '../components/finance/CardHead';
import { CategoryBadge } from '../components/finance/icons';
import { GoalModal } from '../components/finance/GoalModal';
import { ProgressBar } from '../components/finance/ProgressBar';
import { startNewAs } from '../components/finance/TransactionForm';
import { SwipeHint } from '../components/SwipeHint';
import { SwipeRow, type SwipeAction } from '../components/motion/SwipeRow';
import { Select } from '../components/ui/Select';
import { SkeletonScreen } from '../components/ui/Skeleton';
import { SkeletonHandoff } from '../components/ui/SkeletonHandoff';
import { todayKey, totalInBase } from '../domain/ledger';
import { MAX_BUDGET_ROWS, toggleId } from '../domain/uiPreferences';
import { formatPercent, goalsOverview, recurringOverview, shareBasisPoints, sumInCurrency } from '../domain/plans';
import { useGoals } from '../hooks/useGoals';
import { useBudgets } from '../hooks/useBudgets';
import { useCardBills } from '../hooks/useCardBills';
import { useCardMorph } from '../hooks/useCardMorph';
import { useCards } from '../hooks/useCards';
import { useMonthCardSpend } from '../hooks/useMonthCardSpend';
import { refreshFinance, useFinance } from '../store/financeStore';
import { setRevealed } from '../store/lockStore';
import { useReveal } from '../components/LockScreen';
import { useBalanceText } from '../hooks/useBalanceText';
import { showToast } from '../store/toastStore';
import { updateUiPreferences, useUiPreferences } from '../store/uiPreferencesStore';
import type { Route } from '../types/routes';
import { formatMoney } from '../utils/money';
import type { PageProps } from './pageProps';
import { FirstAccountCard } from '../components/finance/FirstAccountCard';
import { formatDate } from '../utils/intl';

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
    <span role="heading" aria-level={2}>
      <button type="button" className="card-link" onClick={onOpen} data-testid={testId}>
        {title}
      </button>
    </span>
  );
}

function hideAction(id: string, title: string): SwipeAction {
  return {
    label: 'Hide',
    name: `Hide ${title} from Home`,
    icon: EyeOff,
    onPress: () => {
      updateUiPreferences((p) => ({ home: { ...p.home, hidden: toggleId(p.home.hidden, id, true) } }));
      showToast(`${title} hidden. Bring it back with Edit.`, 'info');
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
  // No card's bill can be worked out: said plainly, with the reason below (CardBillNote).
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
        <section ref={ref} className="card tone tone--second summary" data-testid="home-cards">
          <CardHead
            title={<CardLink title="Credit cards" onOpen={onOpen} testId="open-cards" />}
            highlight={bills.total.totalMinor > 0}
            value={cards.length === 0 ? undefined : noBill ? 'Not set' : bills.loading ? '…' : formatMoney(bills.total.totalMinor, base)}
            sub={bills.next && <DueText bill={bills.next} />}
            note={cards.length === 0 ? undefined : 'to pay this month'}
            testId="cards-to-pay"
          />
          {cards.length === 0 && <EmptyNote row icon={CreditCard} text="No credit cards yet" action={<EmptyAction label="Add" name="Add a credit card" onPress={onAdd} />} />}
          {cards.length > 0 && (
            <>
              <div className="card-split">
                <Facts row items={[{ label: 'Outstanding', value: formatMoney(owed.totalMinor, base) }, { label: 'Spent this month', value: formatMoney(total.totalMinor, base) }]} />
              </div>
              <CardBillNote bills={bills} />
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
  const goals = useGoals();
  const base = useFinance((s) => s.profile?.baseCurrency ?? 'INR');
  const rates = useFinance((s) => s.rates);
  const overview = useMemo(() => goalsOverview(goals, base, rates.quotes), [goals, base, rates]);
  const [adding, setAdding] = useState(false);
  const { balance } = useBalanceText();
  const ref = useCardMorph<HTMLElement>('section:goals');
  return (
    <>
      <SwipeRow className="swipe-row--card" testId="home-goals-swipe" stacked actions={[addAction('Add a savings goal', () => setAdding(true)), hideAction('goals', 'Savings goals')]}>
        <section ref={ref} className="card tone summary" data-testid="home-goals">
          <CardHead title={<CardLink title="Savings goals" onOpen={onOpen} testId="open-goals" />} note={undefined} value={goals.length > 0 ? <span className="card-head__small">{formatPercent(overview.percentBasisPoints)}</span> : undefined} />
          {goals.length === 0 && <EmptyNote icon={Target} text="No goals yet" action={<EmptyAction label="Add" name="Add a savings goal" onPress={() => setAdding(true)} />} />}
          {goals.length > 0 && (
            <>
              <span className="summary__value">{balance(overview.savedMinor, base)}</span>
              <span className="summary__meta">
                of {formatMoney(overview.targetMinor, base)}
                {overview.achieved > 0 && `, ${overview.achieved} reached`}
              </span>
              {overview.missingCurrencies.length > 0 && <span className="metric__note">{overview.missingCurrencies.join(', ')} not converted (no rate)</span>}
            </>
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
  const active = incomeCount + paymentCount;
  const ref = useCardMorph<HTMLElement>('section:recurring');
  return (
    <SwipeRow className="swipe-row--card" testId="home-recurring-swipe" stacked actions={[addAction('Add an automatic payment', onAdd), hideAction('recurring', 'Recurring')]}>
      <section ref={ref} className="card tone tone--second summary" data-testid="home-recurring">
        <CardHead title={<CardLink title="Recurring" onOpen={onOpen} testId="open-recurring" />} value={active > 0 ? <span className="card-head__small">{active} active</span> : undefined} />
        {active === 0 && <EmptyNote icon={Repeat} text={schedules.length > 0 ? 'None active' : 'Nothing recurring yet'} action={<EmptyAction label={schedules.length > 0 ? 'Open' : 'Add'} name={schedules.length > 0 ? 'Open recurring' : 'Add an automatic payment'} onPress={schedules.length > 0 ? onOpen : onAdd} />} />}
        {active > 0 && (
          next?.nextRunOn && (
            <>
              <span className={`summary__value amount--${next.kind === 'income' ? 'income' : 'expense'}`}>
                {next.kind === 'income' ? '+' : '−'}
                {formatMoney(next.amountMinor, next.currency)}
              </span>
              <span className="summary__meta">
                {next.name}, {formatDay(next.nextRunOn, today)}
              </span>
            </>
          )
        )}
      </section>
    </SwipeRow>
  );
}

const ROW_CHOICES = [{ value: 'all', label: 'All' }, ...Array.from({ length: MAX_BUDGET_ROWS }, (_, index) => ({ value: String(index + 1), label: String(index + 1) }))];

/** How many budgets the card lists, in the edit mode of Home. */
function BudgetRowsSetting() {
  const rows = useUiPreferences((p) => p.homeBudgetRows);
  const hidden = useUiPreferences((p) => p.home.hidden.includes('budget'));
  if (hidden) return null;
  return (
    <div className="card setting-row">
      <span>Budgets shown</span>
      <Select compact value={String(rows)} options={ROW_CHOICES} onChange={(value) => updateUiPreferences(() => ({ homeBudgetRows: value === 'all' ? value : Number(value) }))} ariaLabel="Budgets shown on Home" testId="budget-rows" />
    </div>
  );
}

function BudgetSummary({ onOpen, onCategories }: { onOpen: () => void; onCategories: () => void }) {
  const { lines, overview, base } = useBudgets();
  const [all, setAll] = useState(false);
  const rows = useUiPreferences((p) => p.homeBudgetRows);
  // Closest to the limit first: those are the ones worth a look.
  const budgeted = lines.filter((line) => line.limitMinor !== null).sort((a, b) => b.usedBasisPoints - a.usedBasisPoints);
  const preview = rows === 'all' ? budgeted.length : rows;
  const shown = all ? budgeted : budgeted.slice(0, preview);
  const used = shareBasisPoints(overview.spentMinor, overview.allocatedMinor);
  const left = overview.remainingMinor;
  const ref = useCardMorph<HTMLElement>('section:budgets');
  return (
    <SwipeRow className="swipe-row--card" testId="home-budget-swipe" actions={[
        { label: 'Categories', name: 'Edit categories', icon: Shapes, tone: 'brand', onPress: onCategories },
        hideAction('budget', 'Budgets'),
      ]}>
      <section ref={ref} className="card tone summary" data-testid="home-budget">
        <CardHead
          title={<CardLink title="Budgets" onOpen={onOpen} testId="open-budgets" />}
          value={budgeted.length > 0 ? formatMoney(Math.abs(left), base) : undefined}
          tone={left < 0 ? 'expense' : undefined}
          sub={budgeted.length > 0 && `${formatMoney(overview.spentMinor, base)} of ${formatMoney(overview.allocatedMinor, base)}`}
          note={budgeted.length === 0 ? undefined : left < 0 ? 'over budget' : 'left this month'}
          testId="budget-left"
        />
        {budgeted.length === 0 && <EmptyNote row icon={PiggyBank} text="No budgets yet" action={<EmptyAction label="Set one" name="Set a budget" onPress={onOpen} />} />}
        {budgeted.length > 0 && (
          <>
            <ProgressBar basisPoints={used} tone={left < 0 ? 'over' : used >= 8000 ? 'near' : 'ok'} label={`${formatPercent(used)} of all budgets used`} />
            <ul className="budget-rows">
              {shown.map((line) => (
                <li key={line.category.id} className="budget-rows__item" data-testid="home-budget-row">
                  <CategoryBadge icon={line.category.icon} size={19} />
                  <span className="budget-rows__name">{line.category.name}</span>
                  <span className={`budget-rows__left${(line.remainingMinor ?? 0) < 0 ? ' amount--expense' : ''}`}>
                    {formatMoney(Math.abs(line.remainingMinor ?? 0), line.currency)} {(line.remainingMinor ?? 0) < 0 ? 'over' : 'left'}
                  </span>
                  <ProgressBar basisPoints={line.usedBasisPoints} tone={line.status} label={`${line.category.name}: ${formatPercent(line.usedBasisPoints)} used`} />
                </li>
              ))}
            </ul>
            {budgeted.length > preview && (
              <button type="button" className="link-button card__more" onClick={() => setAll((v) => !v)} aria-expanded={all} data-testid="home-budget-more">
                {all ? 'Show fewer' : `Show all ${budgeted.length}`} <ChevronDown size={16} aria-hidden="true" className={`chevron${all ? ' is-open' : ''}`} />
              </button>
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
  const monthName = formatDate(new Date(), { month: 'short' });
  const sum = (kind: 'income' | 'expense') => totalInBase(monthTotals.filter((t) => t.kind === kind).map((t) => ({ amountMinor: t.totalMinor, currency: t.currency })), base, rates.quotes);
  return (
    <div className="metric-grid">
      {(['income', 'expense'] as const).map((kind) => {
        const total = sum(kind);
        const Icon = kind === 'income' ? TrendingUp : TrendingDown;
        return (
          <SwipeRow key={kind} className="swipe-row--card" stacked testId={`month-${kind}-swipe`} actions={[addAction(kind === 'income' ? 'Add income' : 'Add an expense', () => onAdd(kind)), hideAction('month', 'Income and spending')]}>
            <button type="button" className={`card tone metric metric--${kind}${kind === 'expense' ? ' tone--second' : ''}`} onClick={() => onOpen(kind)} data-testid={`month-${kind}`}>
              <CardHead
                title={
                  <span className="metric__label">
                    <Icon size={18} aria-hidden="true" /> {kind === 'income' ? 'Income' : 'Spent'}
                  </span>
                }
                value={<span className="card-head__small">{monthName}</span>}
              />
              <span className={`metric__value amount--${kind}`}>{total.hasValue ? formatMoney(total.totalMinor, base) : '—'}</span>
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
  const hides = useUiPreferences((p) => p.hideBalances);
  const { hidden } = useBalanceText();
  const { reveal, dialog } = useReveal();
  const accounts = useFinance((s) => s.accounts);
  const rates = useFinance((s) => s.rates);
  const base = useFinance((s) => s.profile?.baseCurrency ?? 'INR');
  const ref = useCardMorph<HTMLElement>('section:accounts');
  return (
    <SwipeRow className="swipe-row--card" testId="home-balance-swipe" actions={[addAction('Add an account', onAdd), hideAction('balance', 'Total balance')]}>
      <section ref={ref} className="card card--quiet">
        <BalanceSummary accounts={accounts} baseCurrency={base} rates={rates} label={<CardLink title="Total balance" onOpen={onOpen} testId="open-accounts" />}
          action={
            hides && (
              <button type="button" className="icon-button balance-eye" onClick={() => (hidden ? reveal() : setRevealed(false))} aria-label={hidden ? 'Show balances' : 'Hide balances'} data-testid="toggle-balances">
                {hidden ? <Eye size={20} aria-hidden="true" /> : <EyeOff size={20} aria-hidden="true" />}
              </button>
            )
          }
        />
        {dialog}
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
          <button type="button" className="link-button" onClick={() => setEditing(true)} aria-label="Edit Home" data-testid="edit-home">
            <LayoutGrid size={16} aria-hidden="true" /> Edit
          </button>
        )}
      </div>
      {!editing && <FirstAccountCard onAdd={open({ name: 'account-new' })} />}
      {!editing && <SwipeHint on="card" />}
      <CustomCards screen="home" cards={cards} editing={editing} onDone={() => setEditing(false)} settings={<BudgetRowsSetting />} />
    </div>
  );
}
