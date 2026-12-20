import { useState } from 'react';
import { ArrowDownLeft, ArrowUpRight, Plus, ReceiptText, RefreshCw } from 'lucide-react';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { BudgetCard } from '../components/finance/BudgetCard';
import { BudgetModal } from '../components/finance/BudgetModal';
import { BudgetOverviewCard } from '../components/finance/BudgetOverviewCard';
import { CardTile } from '../components/finance/CardTile';
import { GoalCard } from '../components/finance/GoalCard';
import { ScheduleRow } from '../components/finance/ScheduleRow';
import type { BudgetLine } from '../domain/plans';
import { useBudgets } from '../hooks/useBudgets';
import { useCards } from '../hooks/useCards';
import { errorMessage } from '../services/cloud/cloudErrors';
import { showToast } from '../store/toastStore';
import type { Category } from '../types/finance';
import { EmptyState } from '../components/EmptyState';
import { AccountRow } from '../components/finance/AccountRow';
import { BalanceSummary } from '../components/finance/BalanceSummary';
import { TransactionRow } from '../components/finance/TransactionRow';
import { SkeletonScreen } from '../components/ui/Skeleton';
import { totalInBase } from '../domain/ledger';
import { archiveCategory, refreshFinance, useFinance } from '../store/financeStore';
import { formatMoney } from '../utils/money';
import type { PageProps } from './pageProps';

/** Home: balance, this month's income and spending, budgets, cards, goals, recurring, accounts and recent activity. */
export function HomePage({ navigate }: PageProps) {
  const status = useFinance((s) => s.status);
  const error = useFinance((s) => s.error);
  const profile = useFinance((s) => s.profile);
  const accounts = useFinance((s) => s.accounts);
  const recent = useFinance((s) => s.recent);
  const monthTotals = useFinance((s) => s.monthTotals);
  const rates = useFinance((s) => s.rates);
  const goals = useFinance((s) => s.goals);
  const schedules = useFinance((s) => s.schedules);
  const budgets = useBudgets();
  const cards = useCards();
  const [editing, setEditing] = useState<BudgetLine | null>(null);
  const [deleting, setDeleting] = useState<Category | null>(null);

  if (status === 'loading' || status === 'idle') return <SkeletonScreen variant="dashboard" label="Loading your finances…" />;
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

  const base = profile?.baseCurrency ?? 'INR';
  const income = totalInBase(monthTotals.filter((t) => t.kind === 'income').map((t) => ({ amountMinor: t.totalMinor, currency: t.currency })), base, rates.quotes);
  const expense = totalInBase(monthTotals.filter((t) => t.kind === 'expense').map((t) => ({ amountMinor: t.totalMinor, currency: t.currency })), base, rates.quotes);
  const active = accounts.filter((a) => a.archivedAt === null && a.kind !== 'credit_card');
  const nameOf = (id: string) => accounts.find((a) => a.id === id)?.name ?? 'Removed account';
  // Budgeted categories first, then the ones with spending this month; the rest live on Budgets.
  const homeLines = budgets.lines.filter((l) => l.budget || l.spentMinor > 0).slice(0, 6);
  const incomeSchedules = schedules.filter((x) => x.kind === 'income' && x.status !== 'ended');
  const autopay = schedules.filter((x) => x.kind === 'expense' && x.status !== 'ended');
  const confirmDelete = async () => {
    const category = deleting;
    setDeleting(null);
    if (!category) return;
    try {
      await archiveCategory(category.id);
      showToast(`${category.name} deleted. Past transactions keep it.`);
    } catch (cause) {
      showToast(errorMessage(cause), 'error');
    }
  };
  const scheduleSection = (title: string, kind: 'income' | 'expense', list: typeof schedules, testId: string) => (
    <section className="card" aria-label={title} data-testid={testId}>
      <div className="card__header">
        <h2 className="card__title">{title}</h2>
        <button type="button" className="link-button" onClick={() => navigate({ name: 'recurring' })}>
          Manage
        </button>
      </div>
      {list.length === 0 ? (
        <p className="card__text">{kind === 'income' ? 'No recurring income yet.' : 'No autopay yet.'}</p>
      ) : (
        <div className="list">
          {list.slice(0, 4).map((x) => (
            <ScheduleRow key={x.id} schedule={x} accountName={nameOf(x.accountId)} onOpen={() => navigate({ name: 'schedule', id: x.id })} />
          ))}
        </div>
      )}
      <button type="button" className="link-button" onClick={() => navigate({ name: 'schedule-new', kind })}>
        <Plus size={16} aria-hidden="true" /> {kind === 'income' ? 'Add recurring income' : 'Add autopay'}
      </button>
    </section>
  );
  const monthName = new Date().toLocaleDateString(undefined, { month: 'long' });

  return (
    <div className="page">
      {profile?.fullName && <p className="greeting">Hi, {profile.fullName.split(' ')[0]}</p>}
      <section className="card card--hero">
        <BalanceSummary accounts={accounts} baseCurrency={base} rates={rates} />
      </section>

      <div className="metric-grid">
        <button type="button" className="card metric metric--income" onClick={() => navigate({ name: 'analytics', view: 'income' })} data-testid="month-income">
          <span className="metric__label">
            <ArrowDownLeft size={16} aria-hidden="true" /> Income · {monthName}
          </span>
          <span className="metric__value amount--income">{income.hasValue ? formatMoney(income.totalMinor, base) : '—'}</span>
          {income.missingCurrencies.length > 0 && <span className="metric__note">{income.hasValue ? '+ ' : ''}{income.missingCurrencies.join(', ')} not converted (no rate)</span>}
        </button>
        <button type="button" className="card metric metric--expense" onClick={() => navigate({ name: 'analytics', view: 'expense' })} data-testid="month-expense">
          <span className="metric__label">
            <ArrowUpRight size={16} aria-hidden="true" /> Spent · {monthName}
          </span>
          <span className="metric__value amount--expense">{expense.hasValue ? formatMoney(expense.totalMinor, base) : '—'}</span>
          {expense.missingCurrencies.length > 0 && <span className="metric__note">{expense.hasValue ? '+ ' : ''}{expense.missingCurrencies.join(', ')} not converted (no rate)</span>}
        </button>
      </div>

      <section className="card" aria-labelledby="home-budget" data-testid="home-budget">
        <div className="card__header">
          <h2 id="home-budget" className="card__title">
            Budget · {monthName}
          </h2>
          <button type="button" className="link-button" onClick={() => navigate({ name: 'budgets' })} data-testid="home-budgets">
            All categories
          </button>
        </div>
        <BudgetOverviewCard overview={budgets.overview} />
        {homeLines.length === 0 ? (
          <p className="card__text">No budgets yet. Open All categories to set a monthly limit.</p>
        ) : (
          <div className="list">
            {homeLines.map((line) => (
              <BudgetCard
                key={line.category.id}
                line={line}
                monthIncomeMinor={budgets.incomeIn(line.currency)}
                onEdit={() => setEditing(line)}
                onDeleteCategory={line.category.isDefault ? undefined : () => setDeleting(line.category)}
                onOpenTransaction={(id) => navigate({ name: 'transaction', id })}
              />
            ))}
          </div>
        )}
      </section>

      <section className="card" aria-labelledby="home-cards" data-testid="home-cards">
        <div className="card__header">
          <h2 id="home-cards" className="card__title">
            Credit cards
          </h2>
          <button type="button" className="link-button" onClick={() => navigate({ name: 'cards' })}>
            View all
          </button>
        </div>
        {cards.length === 0 ? <p className="card__text">No credit cards added.</p> : (
          <div className="goal-grid">
            {cards.map((card) => (
              <CardTile key={card.account.id} card={card} onOpen={() => navigate({ name: 'card', id: card.account.id })} />
            ))}
          </div>
        )}
        <button type="button" className="link-button" onClick={() => navigate({ name: 'card-new' })}>
          <Plus size={16} aria-hidden="true" /> Add credit card
        </button>
      </section>

      <section className="card" aria-labelledby="home-goals" data-testid="home-goals">
        <div className="card__header">
          <h2 id="home-goals" className="card__title">
            Savings goals
          </h2>
          <button type="button" className="link-button" onClick={() => navigate({ name: 'goals' })}>
            View all
          </button>
        </div>
        {goals.length === 0 ? <p className="card__text">No goals yet.</p> : (
          <div className="goal-grid">
            {goals.slice(0, 4).map((goal) => (
              <GoalCard key={goal.id} goal={goal} onOpen={() => navigate({ name: 'goal', id: goal.id })} />
            ))}
          </div>
        )}
        <button type="button" className="link-button" onClick={() => navigate({ name: 'goals' })}>
          <Plus size={16} aria-hidden="true" /> Add goal
        </button>
      </section>

      {scheduleSection('Recurring income', 'income', incomeSchedules, 'home-recurring-income')}
      {scheduleSection('Autopay', 'expense', autopay, 'home-autopay')}

      <section className="card" aria-labelledby="home-accounts">
        <div className="card__header">
          <h2 id="home-accounts" className="card__title">
            Accounts
          </h2>
          <button type="button" className="link-button" onClick={() => navigate({ name: 'accounts' })} data-testid="home-manage-accounts">
            Manage
          </button>
        </div>
        <div className="list">
          {active.map((account) => (
            <AccountRow key={account.id} account={account} onOpen={() => navigate({ name: 'account', id: account.id })} />
          ))}
        </div>
        <button type="button" className="link-button" onClick={() => navigate({ name: 'account-new' })}>
          <Plus size={16} aria-hidden="true" /> Add account
        </button>
      </section>

      <section className="card" aria-labelledby="home-recent">
        <div className="card__header">
          <h2 id="home-recent" className="card__title">
            Recent transactions
          </h2>
          {recent.length > 0 && (
            <button type="button" className="link-button" onClick={() => navigate({ name: 'transactions' })} data-testid="view-all">
              View all
            </button>
          )}
        </div>
        {recent.length === 0 ? (
          <EmptyState
            icon={<ReceiptText size={28} aria-hidden="true" />}
            title="No transactions yet"
            message="Add your first expense or income to see it here."
            action={
              <button type="button" className="button button--primary" onClick={() => navigate({ name: 'add' })}>
                <Plus size={18} aria-hidden="true" /> Add transaction
              </button>
            }
          />
        ) : (
          <div className="list">
            {recent.map((item) => (
              <TransactionRow key={item.id} item={item} onOpen={() => navigate({ name: 'transaction', id: item.id })} />
            ))}
          </div>
        )}
      </section>
      {editing && <BudgetModal isOpen category={editing.category} budget={editing.budget} currency={base} monthIncomeMinor={budgets.incomeIn(editing.budget?.currency ?? base)} onClose={() => setEditing(null)} />}
      <ConfirmDialog
        isOpen={deleting !== null}
        title={`Delete ${deleting?.name ?? 'category'}?`}
        description="It disappears from forms and budgets. Past transactions keep the category name."
        confirmLabel="Delete category"
        destructive
        onCancel={() => setDeleting(null)}
        onConfirm={() => void confirmDelete()}
      />
    </div>
  );
}
