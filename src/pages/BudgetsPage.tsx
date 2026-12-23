import { useEffect, useMemo, useState } from 'react';
import { Eye, EyeOff, Group, Pencil, PiggyBank, Plus, SlidersHorizontal, Trash2, Trophy, Ungroup } from 'lucide-react';
import { EmptyState } from '../components/EmptyState';
import { BudgetCard } from '../components/finance/BudgetCard';
import { BudgetGroupModal } from '../components/finance/BudgetGroupModal';
import { BudgetModal } from '../components/finance/BudgetModal';
import { BudgetOverviewCard } from '../components/finance/BudgetOverviewCard';
import { CategoryModal } from '../components/finance/CategoryModal';
import { DeleteCategoryDialog } from '../components/finance/DeleteCategoryDialog';
import { CustomCards } from '../components/finance/CustomCards';
import { PageHeader } from '../components/finance/PageHeader';
import { SwipeHint } from '../components/SwipeHint';
import { SwipeRow } from '../components/motion/SwipeRow';
import { previousRange } from '../domain/analytics';
import { monthRange, todayKey } from '../domain/ledger';
import { budgetLines, budgetOverview, type BudgetLine } from '../domain/plans';
import { toggleId } from '../domain/uiPreferences';
import { useBudgets } from '../hooks/useBudgets';
import { useCardMorph } from '../hooks/useCardMorph';
import { useCloudQuery } from '../hooks/useCloudQuery';
import { ledgerSummary } from '../services/cloud/planService';
import { useFinance } from '../store/financeStore';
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

/** All expense categories with this month's budget, spending and progress. */
export function BudgetsPage({ navigate, goBack }: PageProps) {
  const { lines, overview, base, incomeIn } = useBudgets();
  const categories = useFinance((s) => s.categories);
  const hiddenIds = useUiPreferences((p) => p.hiddenCategoryIds);
  const cheered = useUiPreferences((p) => p.cheeredMonth);
  const [showHidden, setShowHidden] = useState(false);
  const [adding, setAdding] = useState(false);
  const [groupOpen, setGroupOpen] = useState<{ id: string | null } | null>(null);
  const [target, setTarget] = useState<{ id: string; action: 'budget' | 'category' | 'delete' | null } | null>(null);
  const chosen = lines.find((line) => line.category.id === target?.id) ?? null;
  const close = () => setTarget((t) => t && { ...t, action: null });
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

  const shown = lines.filter((line) => !hiddenIds.includes(line.category.id));
  const hidden = lines.filter((line) => hiddenIds.includes(line.category.id));
  const ungroup = (line: BudgetLine) => {
    updateUiPreferences((p) => ({ budgetGroups: p.budgetGroups.filter((group) => group.id !== line.category.id) }));
    showToast(`${line.category.name} ungrouped`, 'info');
  };
  const card = (line: BudgetLine) => {
    if (line.members) {
      const edit = () => setGroupOpen({ id: line.category.id });
      return (
        <SwipeRow key={line.category.id} testId="budget-swipe" actions={[{ label: 'Edit', icon: Pencil, tone: 'brand', onPress: edit }, { label: 'Ungroup', icon: Ungroup, onPress: () => ungroup(line) }]}>
          <BudgetCard line={line} monthIncomeMinor={0} onEdit={edit} onEditCategory={() => ungroup(line)} onOpenTransaction={(id) => navigate({ name: 'transaction', id })} />
        </SwipeRow>
      );
    }
    const isHidden = hiddenIds.includes(line.category.id);
    return (
      <SwipeRow
        key={line.category.id}
        testId="budget-swipe"
        actions={[
          { label: 'Limit', icon: Pencil, tone: 'brand', onPress: () => setTarget({ id: line.category.id, action: 'budget' }) },
          {
            label: isHidden ? 'Show' : 'Hide',
            icon: isHidden ? Eye : EyeOff,
            onPress: () => {
              updateUiPreferences((p) => ({ hiddenCategoryIds: toggleId(p.hiddenCategoryIds, line.category.id, !isHidden) }));
              showToast(isHidden ? `${line.category.name} is back` : `${line.category.name} hidden. It still counts in totals.`, 'info');
            },
          },
          ...(line.category.isDefault ? [] : [{ label: 'Delete', icon: Trash2, tone: 'danger' as const, onPress: () => setTarget({ id: line.category.id, action: 'delete' }) }]),
        ]}
      >
        <BudgetCard
          line={line}
          monthIncomeMinor={incomeIn(line.currency)}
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
          <button type="button" className="button button--primary button--small" onClick={() => setAdding(true)} data-testid="add-budget-category">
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
              <section ref={overviewRef} className="card">
                <BudgetOverviewCard overview={overview} />
              </section>
            ),
          },
          {
            id: 'categories',
            title: 'Categories',
            content: (
              <div className="group">
                <div className="toolbar">
                  <h2 className="group__title">Categories</h2>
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
                    <EmptyState icon={<PiggyBank size={28} aria-hidden="true" />} title="No expense categories" message="Add a category to start budgeting." />
                  </section>
                ) : (
                  <div className="hinted">
                  <SwipeHint on="budget" />
                  <section className="card list--swipe cascade" aria-label="Category budgets">
                    {shown.map(card)}
                    {showHidden && hidden.map(card)}
                  </section>
                  </div>
                )}
                {hidden.length > 0 && (
                  <button type="button" className="link-button" onClick={() => setShowHidden((v) => !v)} aria-expanded={showHidden} data-testid="toggle-hidden-budgets">
                    {showHidden ? 'Leave out hidden categories' : `Show ${hidden.length} hidden ${hidden.length === 1 ? 'category' : 'categories'}`}
                  </button>
                )}
              </div>
            ),
          },
        ]}
      />
      <CategoryModal
        isOpen={adding}
        kind="expense"
        existing={categories}
        onClose={() => setAdding(false)}
        onSaved={(category) => {
          setAdding(false);
          showToast(`${category.name} added`);
        }}
      />
      <BudgetGroupModal isOpen={groupOpen !== null} groupId={groupOpen?.id ?? null} onClose={() => setGroupOpen(null)} />
      {chosen && !chosen.members && (
        <>
          <BudgetModal isOpen={target?.action === 'budget'} category={chosen.category} budget={chosen.budget} currency={base} monthIncomeMinor={incomeIn(chosen.budget?.currency ?? base)} onClose={close} />
          <CategoryModal
            isOpen={target?.action === 'category'}
            kind="expense"
            category={chosen.category}
            existing={categories}
            onClose={close}
            onSaved={(category) => {
              close();
              showToast(`${category.name} saved`);
            }}
          />
          <DeleteCategoryDialog category={chosen.category} isOpen={target?.action === 'delete'} onClose={close} />
        </>
      )}
    </div>
  );
}
