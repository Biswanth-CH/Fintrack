import { ChevronRight, Plus } from 'lucide-react';
import { useOrderedCategories } from '../../hooks/useOrderedCategories';
import { useFinance } from '../../store/financeStore';
import { useUiPreferences } from '../../store/uiPreferencesStore';
import type { Category } from '../../types/finance';
import { Modal } from '../Modal';
import { CategoryBadge } from './icons';

interface AddBudgetModalProps {
  isOpen: boolean;
  onClose: () => void;
  onPick: (category: Category) => void;
  onNewCategory: () => void;
}

/** Which category gets a budget: every one without its own, also those that share a group's limit. */
export function AddBudgetModal({ isOpen, onClose, onPick, onNewCategory }: AddBudgetModalProps) {
  const categories = useOrderedCategories('expense');
  const budgets = useFinance((s) => s.budgets);
  const groups = useUiPreferences((p) => p.budgetGroups);
  const free = categories.filter((category) => !budgets.some((budget) => budget.categoryId === category.id));
  return (
    <Modal isOpen={isOpen} onClose={onClose} title="Add a budget">
      <div className="login-list">
        {free.map((category) => {
          const group = groups.find((each) => each.categoryIds.includes(category.id));
          return (
            <button key={category.id} type="button" className="settings-row" onClick={() => onPick(category)} data-testid="budget-option">
              <CategoryBadge icon={category.icon} size={20} />
              <span className="settings-row__label">
                {category.name}
                {group && <span className="settings-row__hint">Also in {group.name}</span>}
              </span>
              <ChevronRight size={18} aria-hidden="true" className="settings-row__chevron" />
            </button>
          );
        })}
        <button type="button" className="settings-row" onClick={onNewCategory} data-testid="budget-new-category">
          <span className="login-list__add">
            <Plus size={20} aria-hidden="true" />
          </span>
          <span className="settings-row__label">New category</span>
        </button>
      </div>
    </Modal>
  );
}
