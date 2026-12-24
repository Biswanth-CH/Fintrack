import { useState } from 'react';
import { ArrowUpDown, Check, ChevronRight, Eye, EyeOff, Pencil, Plus, Trash2 } from 'lucide-react';
import { CategoryModal } from '../components/finance/CategoryModal';
import { DeleteCategoryDialog } from '../components/finance/DeleteCategoryDialog';
import { SubcategoryModal } from '../components/finance/SubcategoryModal';
import { ToSubcategoryDialog } from '../components/finance/ToSubcategoryDialog';
import { SettingsSwitch } from '../components/SettingsRow';
import { errorMessage } from '../services/cloud/cloudErrors';
import { Segmented } from '../components/motion/PillBar';
import { CategoryBadge } from '../components/finance/icons';
import { PageHeader } from '../components/finance/PageHeader';
import { SortableCards } from '../components/motion/SortableCards';
import { SwipeHint } from '../components/SwipeHint';
import { SwipeRow, type SwipeAction } from '../components/motion/SwipeRow';
import { budgetLimit } from '../domain/plans';
import { reorderWithin, toggleId } from '../domain/uiPreferences';
import { useBudgets } from '../hooks/useBudgets';
import { useOrderedCategories } from '../hooks/useOrderedCategories';
import { checkSubcategories, useFinance } from '../store/financeStore';
import { showToast } from '../store/toastStore';
import { useSubcategoriesOn } from '../hooks/useSubcategories';
import { updateUiPreferences, useUiPreferences } from '../store/uiPreferencesStore';
import type { Category, CategoryKind, Subcategory } from '../types/finance';
import { formatMoney } from '../utils/money';
import type { PageProps } from './pageProps';

/** Edit categories: add, rename, change icon and limit, hide from forms, reorder, delete. */
export function CategoriesPage({ goBack }: PageProps) {
  const [kind, setKind] = useState<CategoryKind>('expense');
  const [reordering, setReordering] = useState(false);
  const [adding, setAdding] = useState(false);
  const [target, setTarget] = useState<{ id: string; action: 'edit' | 'delete' | 'under' | null } | null>(null);
  const withSubcategories = useSubcategoriesOn();
  const subcategories = useFinance((s) => s.subcategories);
  /** The subcategory form: which category, and which one of it (null: a new one). Kept while it closes. */
  const [sub, setSub] = useState<{ categoryId: string; edited: Subcategory | null; open: boolean } | null>(null);
  const [checking, setChecking] = useState(false);
  const categories = useFinance((s) => s.categories);
  const budgets = useFinance((s) => s.budgets);
  const groups = useUiPreferences((p) => p.budgetGroups);
  const hidden = useUiPreferences((p) => p.hiddenCategoryIds);
  const sort = useUiPreferences((p) => p.categorySort);
  const { incomeIn } = useBudgets();
  const list = useOrderedCategories(kind);
  const chosen = categories.find((c) => c.id === target?.id);
  const subCategory = categories.find((c) => c.id === sub?.categoryId);
  const switchSubcategories = async (on: boolean) => {
    if (!on) return updateUiPreferences(() => ({ subcategoriesOn: false }));
    setChecking(true);
    try {
      if (await checkSubcategories()) updateUiPreferences(() => ({ subcategoriesOn: true }));
      else showToast('This needs the latest database update.', 'error');
    } catch (cause) {
      showToast(errorMessage(cause), 'error');
    } finally {
      setChecking(false);
    }
  };
  const close = () => setTarget((t) => t && { ...t, action: null });

  const setHidden = (category: Category, hide: boolean) => {
    updateUiPreferences((p) => ({ hiddenCategoryIds: toggleId(p.hiddenCategoryIds, category.id, hide) }));
    showToast(hide ? `${category.name} hidden from forms` : `${category.name} shown in forms`, 'info');
  };
  const limitText = (category: Category): string | null => {
    if (category.kind === 'income') return null;
    const group = groups.find((each) => each.categoryIds.includes(category.id));
    const budget = budgets.find((b) => b.categoryId === category.id);
    if (group && !budget) return `Shares the ${group.name} limit`;
    return budget ? `${formatMoney(budgetLimit(budget, incomeIn(budget.currency)), budget.currency)} monthly limit` : 'No monthly limit';
  };
  const actionsFor = (category: Category): SwipeAction[] => {
    const isHidden = hidden.includes(category.id);
    return [
      { label: 'Edit', icon: Pencil, tone: 'brand', onPress: () => setTarget({ id: category.id, action: 'edit' }) },
      { label: isHidden ? 'Show' : 'Hide', icon: isHidden ? Eye : EyeOff, onPress: () => setHidden(category, !isHidden) },
      { label: 'Delete', icon: Trash2, tone: 'danger', onPress: () => setTarget({ id: category.id, action: 'delete' }) },
    ];
  };
  const row = (category: Category) => {
    const limit = limitText(category);
    const isHidden = hidden.includes(category.id);
    const own = withSubcategories && !reordering ? subcategories.filter((each) => each.categoryId === category.id) : [];
    return (
      <SwipeRow key={category.id} actions={actionsFor(category)} disabled={reordering} testId="category-row">
        <div className="category-line">
          <button type="button" className={`account-row${isHidden ? ' is-muted' : ''}`} onClick={() => !reordering && setTarget({ id: category.id, action: 'edit' })}>
            <CategoryBadge icon={category.icon} />
            <span className="account-row__text">
              <span className="account-row__name">{category.name}</span>
              {limit && <span className="account-row__meta">{limit}</span>}
              {isHidden && <span className="account-row__meta">Hidden from forms</span>}
            </span>
            {!reordering && !withSubcategories && <ChevronRight size={18} aria-hidden="true" className="account-row__chevron" />}
          </button>
          {withSubcategories && !reordering && (
            <button type="button" className="icon-button category-line__add" onClick={() => setSub({ categoryId: category.id, edited: null, open: true })} aria-label={`Add a subcategory to ${category.name}`} data-testid="add-subcategory">
              <Plus size={18} aria-hidden="true" />
            </button>
          )}
        </div>
        {own.length > 0 && (
          <div className="chips category-line__subs" role="group" aria-label={`Subcategories of ${category.name}`}>
            {own.map((each) => (
              <button key={each.id} type="button" className="chip" onClick={() => setSub({ categoryId: category.id, edited: each, open: true })} aria-label={`Edit ${each.name}`} data-testid="subcategory">
                {each.name}
              </button>
            ))}
          </div>
        )}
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
      <Segmented label="Category type" testPrefix="categories-" value={kind} onChange={setKind} options={[{ value: 'expense', label: 'Expense' }, { value: 'income', label: 'Income' }]} />
      <section className="card settings-list" aria-label="Subcategories">
        <SettingsSwitch label="Subcategories" checked={withSubcategories} disabled={checking} onChange={(on) => void switchSubcategories(on)} testId="subcategories-switch" />
      </section>
      <div className="toolbar">
        <p className="page-subtitle">{reordering ? 'Drag to reorder' : sort === 'smart' ? 'Most used first' : 'In your order'}</p>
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
      {!reordering && <SwipeHint on="category" />}
      <section key={kind} className="card list--swipe" aria-label={`${kind} categories`}>
        {reordering ? (
          <SortableCards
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
      {sub && subCategory && <SubcategoryModal isOpen={sub.open} category={subCategory} subcategory={sub.edited} onClose={() => setSub((s) => s && { ...s, open: false })} />}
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
            onMoveUnder={withSubcategories ? () => setTarget({ id: chosen.id, action: 'under' }) : undefined}
          />
          <ToSubcategoryDialog category={chosen} isOpen={target?.action === 'under'} onClose={close} />
          <DeleteCategoryDialog category={chosen} isOpen={target?.action === 'delete'} onClose={close} />
        </>
      )}
    </div>
  );
}
