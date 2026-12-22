import { useState } from 'react';
import { ArrowUpDown, Check, ChevronRight, Eye, EyeOff, Pencil, Plus, Trash2 } from 'lucide-react';
import { CategoryModal } from '../components/finance/CategoryModal';
import { DeleteCategoryDialog } from '../components/finance/DeleteCategoryDialog';
import { CategoryIcon } from '../components/finance/icons';
import { PageHeader } from '../components/finance/PageHeader';
import { SortableCards } from '../components/motion/SortableCards';
import { SwipeRow, type SwipeAction } from '../components/motion/SwipeRow';
import { budgetLimit } from '../domain/plans';
import { reorderWithin, toggleId } from '../domain/uiPreferences';
import { useBudgets } from '../hooks/useBudgets';
import { useOrderedCategories } from '../hooks/useOrderedCategories';
import { useFinance } from '../store/financeStore';
import { showToast } from '../store/toastStore';
import { updateUiPreferences, useUiPreferences } from '../store/uiPreferencesStore';
import type { Category, CategoryKind } from '../types/finance';
import { formatMoney } from '../utils/money';
import type { PageProps } from './pageProps';

/** Edit categories: add, rename, change icon and limit, hide from forms, reorder, delete. */
export function CategoriesPage({ goBack }: PageProps) {
  const [kind, setKind] = useState<CategoryKind>('expense');
  const [reordering, setReordering] = useState(false);
  const [adding, setAdding] = useState(false);
  const [target, setTarget] = useState<{ id: string; action: 'edit' | 'delete' | null } | null>(null);
  const categories = useFinance((s) => s.categories);
  const budgets = useFinance((s) => s.budgets);
  const hidden = useUiPreferences((p) => p.hiddenCategoryIds);
  const sort = useUiPreferences((p) => p.categorySort);
  const { incomeIn } = useBudgets();
  const list = useOrderedCategories(kind);
  const chosen = categories.find((c) => c.id === target?.id);
  const close = () => setTarget((t) => t && { ...t, action: null });

  const setHidden = (category: Category, hide: boolean) => {
    updateUiPreferences((p) => ({ hiddenCategoryIds: toggleId(p.hiddenCategoryIds, category.id, hide) }));
    showToast(hide ? `${category.name} hidden from forms` : `${category.name} shown in forms`, 'info');
  };
  const limitText = (category: Category): string | null => {
    if (category.kind === 'income') return null;
    const budget = budgets.find((b) => b.categoryId === category.id);
    return budget ? `${formatMoney(budgetLimit(budget, incomeIn(budget.currency)), budget.currency)} monthly limit` : 'No monthly limit';
  };
  const actionsFor = (category: Category): SwipeAction[] => {
    const isHidden = hidden.includes(category.id);
    return [
      { label: 'Edit', icon: Pencil, tone: 'brand', onPress: () => setTarget({ id: category.id, action: 'edit' }) },
      { label: isHidden ? 'Show' : 'Hide', icon: isHidden ? Eye : EyeOff, onPress: () => setHidden(category, !isHidden) },
      ...(category.isDefault ? [] : [{ label: 'Delete', icon: Trash2, tone: 'danger' as const, onPress: () => setTarget({ id: category.id, action: 'delete' }) }]),
    ];
  };
  const row = (category: Category) => {
    const limit = limitText(category);
    const isHidden = hidden.includes(category.id);
    return (
      <SwipeRow key={category.id} actions={actionsFor(category)} disabled={reordering} testId="category-row">
        <button type="button" className={`account-row${isHidden ? ' is-muted' : ''}`} onClick={() => !reordering && setTarget({ id: category.id, action: 'edit' })}>
          <span className="tx-row__icon tx-row__icon--neutral">
            <CategoryIcon name={category.icon} />
          </span>
          <span className="account-row__text">
            <span className="account-row__name">{category.name}</span>
            {limit && <span className="account-row__meta">{limit}</span>}
            {isHidden && <span className="account-row__meta">Hidden from forms</span>}
          </span>
          {!reordering && <ChevronRight size={18} aria-hidden="true" className="account-row__chevron" />}
        </button>
      </SwipeRow>
    );
  };

  return (
    <div className="page">
      <PageHeader
        title="Categories"
        onBack={goBack}
        action={
          <button type="button" className="button button--primary button--small" onClick={() => setAdding(true)} data-testid="add-category">
            <Plus size={18} aria-hidden="true" /> Add
          </button>
        }
      />
      <div className="segmented" role="radiogroup" aria-label="Category type">
        {(['expense', 'income'] as const).map((value) => (
          <button key={value} type="button" role="radio" aria-checked={kind === value} className={`segmented__option${kind === value ? ' is-active' : ''}`} onClick={() => setKind(value)} data-testid={`categories-${value}`}>
            {value === 'expense' ? 'Expense' : 'Income'}
          </button>
        ))}
      </div>
      <div className="toolbar">
        <p className="page-subtitle">{reordering ? 'Drag the dots into your order.' : sort === 'smart' ? 'Most used first' : 'In your order'}</p>
        <div className="toolbar__actions">
          {sort === 'manual' && !reordering && (
            <button type="button" className="link-button" onClick={() => updateUiPreferences(() => ({ categorySort: 'smart' }))}>
              Most used first
            </button>
          )}
          <button type="button" className="link-button" onClick={() => setReordering((v) => !v)} aria-pressed={reordering} data-testid="reorder-categories">
            {reordering ? <Check size={16} aria-hidden="true" /> : <ArrowUpDown size={16} aria-hidden="true" />} {reordering ? 'Done' : 'Reorder'}
          </button>
        </div>
      </div>
      <section key={kind} className="card list--swipe" aria-label={`${kind} categories`}>
        {reordering ? (
          <SortableCards
            variant="row"
            editing
            cards={list.map((category) => ({ id: category.id, title: category.name, content: row(category) }))}
            onReorder={(ids) =>
              updateUiPreferences((p) => ({
                categorySort: 'manual',
                categoryOrder: reorderWithin([...ids.filter((id) => !p.categoryOrder.includes(id)), ...p.categoryOrder], ids),
              }))
            }
          />
        ) : (
          <div className="cascade">{list.map(row)}</div>
        )}
      </section>
      {!reordering && <p className="page-subtitle">Swipe a category to hide or delete it. Built-in categories can be edited or hidden, not deleted.</p>}
      <CategoryModal
        isOpen={adding}
        kind={kind}
        existing={categories}
        onClose={() => setAdding(false)}
        onSaved={(category) => {
          setAdding(false);
          showToast(`${category.name} added`);
        }}
      />
      {chosen && (
        <>
          <CategoryModal
            isOpen={target?.action === 'edit'}
            kind={chosen.kind}
            category={chosen}
            existing={categories}
            onClose={close}
            onSaved={(category) => {
              close();
              showToast(`${category.name} saved`);
            }}
          />
          <DeleteCategoryDialog category={chosen} isOpen={target?.action === 'delete'} onClose={close} />
        </>
      )}
    </div>
  );
}
