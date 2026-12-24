import { useEffect, useMemo, useState } from 'react';
import { Group, Pencil, PiggyBank, Plus, SlidersHorizontal, Trash2, Trophy, Ungroup } from 'lucide-react';
import { EmptyState } from '../components/EmptyState';
import { AddBudgetModal } from '../components/finance/AddBudgetModal';
import { BudgetCard } from '../components/finance/BudgetCard';
import { BudgetGroupModal } from '../components/finance/BudgetGroupModal';
import { BudgetModal } from '../components/finance/BudgetModal';
import { BudgetOverviewCard } from '../components/finance/BudgetOverviewCard';
import { CardArt } from '../components/finance/CardArt';
import { CategoryModal } from '../components/finance/CategoryModal';
import { CustomCards } from '../components/finance/CustomCards';
import { PageHeader } from '../components/finance/PageHeader';
import { SwipeHint } from '../components/SwipeHint';
import { SwipeRow } from '../components/motion/SwipeRow';
import { previousRange } from '../domain/analytics';
import { monthRange, todayKey } from '../domain/ledger';
import { budgetLines, budgetOverview, type BudgetLine } from '../domain/plans';
import { useBudgets } from '../hooks/useBudgets';
import { useCardMorph } from '../hooks/useCardMorph';
import { useCloudQuery } from '../hooks/useCloudQuery';
import { ledgerSummary } from '../services/cloud/planService';
import { newId } from '../lib/ids';
import { errorMessage } from '../services/cloud/cloudErrors';
import { deleteBudget, getFinanceState, setBudget, useFinance } from '../store/financeStore';
import { showToast } from '../store/toastStore';
import { updateUiPreferences, useUiPreferences } from '../store/uiPreferencesStore';
import { celebrate } from '../utils/celebrate';
import type { PageProps } from './pageProps';
import { formatDate } from '../utils/intl';

/** Last month's name when every budget held (measured against today's limits), else null. */
function useKeptLastMonth(): { month: string; name: string } | null {
  const categories = useFinance((s) => s.categories);
  const budgets = useFinance((s) => s.budgets);
  const base = useFinance((s) => s.profile?.baseCurrency ?? 'INR');
  const rates = useFinance((s) => s.rates);
  const groups = useUiPreferences((p) => p.budgetGroups);
  const range = previousRange({ ...monthRange(todayKey()), bucket: 'month' });
  const { data } = useCloudQuery(range && budgets.length + groups.length > 0 ? `budget-last|${range.from}` : null, () => ledgerSummary(range?.from ?? null, range?.to ?? null, 'month'));
  return useMemo(() => {
    if (!data || !range?.from) return null;
    const lines = budgetLines(categories, budgets, data, base, rates.quotes, groups).filter((line) => line.limitMinor !== null);
    const overview = budgetOverview(lines, data, base, rates.quotes);
    const kept = overview.spentMinor > 0 && overview.missingCurrencies.length === 0 && lines.every((line) => line.status !== 'over');
    return kept ? { month: range.from.slice(0, 7), name: formatDate(new Date(`${range.from}T00:00:00`), { month: 'long' }) } : null;
  }, [data, range?.from, categories, budgets, base, rates, groups]);
}

/** The budgets the person has set, for categories and groups, with this month's spending and progress. */
export function BudgetsPage({ navigate, goBack }: PageProps) {
  const { lines: all, overview, base, incomeIn } = useBudgets();
  const lines = all.filter((line) => line.limitMinor !== null);
  // A group and the budgets of its own categories, which follow it, share one block.
  const blocks = lines.reduce<BudgetLine[][]>((made, line) => {
    const last = made[made.length - 1];
    if (line.within && last) last.push(line);
    else made.push([line]);
    return made;
  }, []);
  const categories = useFinance((s) => s.categories);
  const cheered = useUiPreferences((p) => p.cheeredMonth);
  const budgets = useFinance((s) => s.budgets);
  const [adding, setAdding] = useState<'budget' | 'category' | null>(null);
  const [groupOpen, setGroupOpen] = useState<{ id: string | null } | null>(null);
  const [target, setTarget] = useState<{ id: string; action: 'budget' | 'category' | null } | null>(null);
  const chosen = categories.find((category) => category.id === target?.id);
  const chosenBudget = budgets.find((budget) => budget.categoryId === target?.id) ?? null;
  const close = () => setTarget((t) => t && { ...t, action: null });
  // One at a time, so the list stays short.
  const [openId, setOpenId] = useState<string | null>(null);
  const shownAs = (id: string) => ({ open: openId === id, onToggle: () => setOpenId((now) => (now === id ? null : id)) });
  const [editing, setEditing] = useState(false);
  const overviewRef = useCardMorph<HTMLElement>('section:budgets');
  const monthName = formatDate(new Date(), { month: 'long', year: 'numeric' });
  const kept = useKeptLastMonth();
  const keptMonth = kept?.month ?? null;

  useEffect(() => {
    if (!keptMonth || cheered === keptMonth) return;
    updateUiPreferences(() => ({ cheeredMonth: keptMonth }));
    celebrate();
  }, [keptMonth, cheered]);

  const ungroup = (line: BudgetLine) => {
    updateUiPreferences((p) => ({ budgetGroups: p.budgetGroups.filter((group) => group.id !== line.category.id) }));
    showToast(`${line.category.name} ungrouped`, 'info');
  };
  const remove = async ({ category, budget }: BudgetLine) => {
    if (!budget) return;
    const undo = () => {
      setBudget({ id: newId(), categoryId: category.id, currency: budget.currency, rule: budget.rule }, newId()).catch((cause: unknown) => showToast(errorMessage(cause), 'error'));
    };
    try {
      await deleteBudget(category.id, newId());
      showToast(`${category.name} budget removed`, 'info', { label: 'Undo', onPress: undo, lasts: 6000 });
    } catch (cause) {
      showToast(errorMessage(cause), 'error');
    }
  };
  const card = (line: BudgetLine) => {
    if (line.members) {
      const edit = () => setGroupOpen({ id: line.category.id });
      return (
        <SwipeRow key={line.category.id} testId="budget-swipe" actions={[{ label: 'Edit', icon: Pencil, tone: 'brand', onPress: edit }, { label: 'Ungroup', worded: true, icon: Ungroup, onPress: () => ungroup(line) }]}>
          <BudgetCard line={line} {...shownAs(line.category.id)} onEdit={edit} onEditCategory={() => ungroup(line)} onOpenTransaction={(id) => navigate({ name: 'transaction', id })} />
        </SwipeRow>
      );
    }
    return (
      <SwipeRow
        key={line.category.id}
        testId="budget-swipe"
        actions={[
          { label: 'Limit', icon: Pencil, tone: 'brand', onPress: () => setTarget({ id: line.category.id, action: 'budget' }) },
          { label: 'Remove', icon: Trash2, tone: 'danger', onPress: () => void remove(line) },
        ]}
      >
        <BudgetCard
          line={line}
          {...shownAs(line.category.id)}
          onEdit={() => setTarget({ id: line.category.id, action: 'budget' })}
          onEditCategory={() => setTarget({ id: line.category.id, action: 'category' })}
          onOpenTransaction={(id) => navigate({ name: 'transaction', id })}
        />
      </SwipeRow>
    );
  };

  return (
    <div className="page">
      <PageHeader
        title="Budgets"
        onBack={goBack}
        onRearrange={editing ? undefined : () => setEditing(true)}
        action={
          <button type="button" className="button button--primary button--small" onClick={() => setAdding('budget')} data-testid="add-budget-category">
            <Plus size={18} aria-hidden="true" /> Add
          </button>
        }
      />
      <p className="page-subtitle">{monthName}</p>
      {kept && (
        <p className="inline-note inline-note--good" data-testid="budget-milestone">
          <Trophy size={16} aria-hidden="true" /> {kept.name} stayed within today’s budgets.
        </p>
      )}
      <CustomCards
        screen="budgets"
        editing={editing}
        onDone={() => setEditing(false)}
        cards={[
          {
            id: 'total',
            title: 'All budgets',
            content: (
              <section ref={overviewRef} className="card card--pad">
                <CardArt kind="pad" />
                <BudgetOverviewCard overview={overview} />
              </section>
            ),
          },
          {
            id: 'categories',
            title: 'Your budgets',
            content: (
              <div className="group">
                <div className="toolbar">
                  <h2 className="group__title">Your budgets</h2>
                  <div className="toolbar__actions">
                  <button type="button" className="link-button" onClick={() => setGroupOpen({ id: null })} aria-label="Group categories under one limit" data-testid="group-categories">
                    <Group size={16} aria-hidden="true" /> Group
                  </button>
                  <button type="button" className="link-button" onClick={() => navigate({ name: 'categories' })} aria-label="Edit categories"
            data-testid="edit-categories">
                    <SlidersHorizontal size={16} aria-hidden="true" /> Edit
                  </button>
                  </div>
                </div>
                {lines.length === 0 ? (
                  <section className="card">
                    <EmptyState icon={<PiggyBank size={28} aria-hidden="true" />} title="No budgets yet" message="Pick a category and set a limit." action={<button type="button" className="button button--primary button--small" onClick={() => setAdding('budget')} data-testid="first-budget"><Plus size={18} aria-hidden="true" /> Add budget</button>} />
                  </section>
                ) : (
                  <div className="hinted">
                  <SwipeHint on="budget" />
                  <section className="card list--swipe budget-list cascade" aria-label="Your budgets">
                    {blocks.map((block) => {
                      const [first] = block;
                      return block.length === 1 ? card(first!) : (
                        <div key={first!.category.id} className="budget-group" role="group" aria-label={first!.category.name} data-testid="budget-group">
                          {block.map(card)}
                        </div>
                      );
                    })}
                  </section>
                  </div>
                )}
              </div>
            ),
          },
        ]}
      />
      <AddBudgetModal
        isOpen={adding === 'budget'}
        onClose={() => setAdding(null)}
        onPick={(category) => {
          setAdding(null);
          setTarget({ id: category.id, action: 'budget' });
        }}
        onNewCategory={() => setAdding('category')}
      />
      <CategoryModal
        isOpen={adding === 'category'}
        kind="expense"
        existing={categories}
        onClose={() => setAdding(null)}
        onSaved={(category) => {
          setAdding(null);
          showToast(`${category.name} added`);
          // Made here to budget it, so ask for the limit when it was left out.
          if (!getFinanceState().budgets.some((budget) => budget.categoryId === category.id)) setTarget({ id: category.id, action: 'budget' });
        }}
      />
      <BudgetGroupModal isOpen={groupOpen !== null} groupId={groupOpen?.id ?? null} onClose={() => setGroupOpen(null)} />
      {chosen && (
        <>
          <BudgetModal isOpen={target?.action === 'budget'} category={chosen} budget={chosenBudget} currency={base} monthIncomeMinor={incomeIn(chosenBudget?.currency ?? base)} onClose={close} />
          <CategoryModal
            isOpen={target?.action === 'category'}
            kind="expense"
            category={chosen}
            existing={categories}
            onClose={close}
            onSaved={(category) => {
              close();
              showToast(`${category.name} saved`);
            }}
          />
        </>
      )}
    </div>
  );
}
