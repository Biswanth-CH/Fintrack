import { useEffect, useId, useRef, useState } from 'react';
import { MAX_GROUP_NAME, withBudgetGroup } from '../../domain/uiPreferences';
import { sumInCurrency, type BudgetLine } from '../../domain/plans';
import { useBudgets } from '../../hooks/useBudgets';
import { useOrderedCategories } from '../../hooks/useOrderedCategories';
import { newId } from '../../lib/ids';
import { useFinance } from '../../store/financeStore';
import { showToast } from '../../store/toastStore';
import { updateUiPreferences, useUiPreferences } from '../../store/uiPreferencesStore';
import { iconFromName } from '../../utils/categoryLetter';
import { parseAmount, toDecimalString } from '../../utils/money';
import { Modal } from '../Modal';
import { CategoryBadge } from './icons';
import { refuse } from '../../utils/shake';
import { AmountInput } from '../ui/AmountInput';
import { Req } from '../ui/Req';
import { useClearOnChange } from '../../hooks/useClearOnChange';

/** Makes or edits a group: two or more expense categories under one monthly limit. */
export function BudgetGroupModal({ isOpen, groupId, onClose }: { isOpen: boolean; groupId: string | null; onClose: () => void }) {
  const groups = useUiPreferences((p) => p.budgetGroups);
  const rates = useFinance((s) => s.rates);
  const { lines, base } = useBudgets();
  const categories = useOrderedCategories('expense');
  const group = groups.find((each) => each.id === groupId);
  const currency = group?.currency ?? base;
  const [name, setName] = useState('');
  const [chosen, setChosen] = useState<string[]>([]);
  const [limit, setLimit] = useState('');
  /** Until a limit is typed, it follows the limits of the chosen categories. */
  const [typed, setTyped] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useClearOnChange({ name, chosen, limit }, () => setError(null));
  const fid = useId();
  const latest = useRef(group);
  latest.current = group;

  useEffect(() => {
    if (!isOpen) return;
    const current = latest.current;
    setName(current?.name ?? '');
    setChosen(current?.categoryIds ?? []);
    setLimit(current ? toDecimalString(current.limitMinor, current.currency) : '');
    setTyped(current !== undefined);
    setError(null);
  }, [isOpen]);

  const together = (ids: readonly string[]): string => {
    const own = lines.filter((line): line is BudgetLine & { limitMinor: number } => ids.includes(line.category.id) && line.limitMinor !== null);
    const { totalMinor } = sumInCurrency(own.map((line) => ({ totalMinor: line.limitMinor, currency: line.currency })), currency, rates.quotes);
    return totalMinor > 0 ? toDecimalString(totalMinor, currency) : '';
  };
  const toggle = (id: string) => {
    const next = chosen.includes(id) ? chosen.filter((each) => each !== id) : [...chosen, id];
    setChosen(next);
    if (!typed) setLimit(together(next));
  };

  const save = () => {
    const title = name.trim();
    const picked = categories.filter((category) => chosen.includes(category.id)).map((category) => category.id);
    if (!title) return setError(refuse('Give the group a name.'));
    if (picked.length < 2) return setError(refuse('Choose at least two categories.'));
    const parsed = parseAmount(limit, currency);
    if (!parsed.ok) return setError(refuse(parsed.error));
    updateUiPreferences((p) => ({
      budgetGroups: withBudgetGroup(p.budgetGroups, { id: group?.id ?? newId(), name: title, icon: iconFromName(title) ?? 'circle-ellipsis', categoryIds: picked, currency, limitMinor: parsed.amountMinor }),
    }));
    showToast(`${title} saved`);
    onClose();
  };

  return (
    <Modal isOpen={isOpen} onClose={onClose} title={group ? 'Edit group' : 'Group categories'} description="One monthly limit for several categories." placement="top">
      <form
        className="form"
        onSubmit={(event) => {
          event.preventDefault();
          save();
        }}
        noValidate
      >
        <div className="field">
          <label htmlFor={`${fid}-name`} className="field__label">
            Group name<Req />
          </label>
          <input id={`${fid}-name`} className="field__input" maxLength={MAX_GROUP_NAME} placeholder="e.g. Living costs" value={name} onChange={(event) => setName(event.target.value)} data-testid="group-name" />
        </div>
        <fieldset className="field">
          <legend className="field__label">Categories<Req /></legend>
          <div className="check-chips">
            {categories.map((category) => {
              const other = groups.find((each) => each.id !== group?.id && each.categoryIds.includes(category.id));
              return (
                <button key={category.id} type="button" role="checkbox" aria-checked={chosen.includes(category.id)} className={`chip${chosen.includes(category.id) ? ' is-selected' : ''}`} onClick={() => toggle(category.id)} data-testid="group-option">
                  <CategoryBadge icon={category.icon} size={16} /> {category.name}
                  {other && <span className="visually-hidden">, now in {other.name}</span>}
                </button>
              );
            })}
          </div>
        </fieldset>
        <div className="field">
          <label htmlFor={`${fid}-limit`} className="field__label">
            Monthly limit ({currency})<Req />
          </label>
          <AmountInput
            id={`${fid}-limit`}
            className="field__input"
            value={limit}
            onValue={(text) => {
              setTyped(text.trim() !== '');
              setLimit(text);
            }}
            data-testid="group-limit"
          />
          <span className="field__hint">Their own budgets stay.</span>
        </div>
        {error && (
          <p className="inline-alert" role="alert">
            {error}
          </p>
        )}
        <div className="modal__actions modal__actions--sticky">
          <button type="button" className="button button--ghost" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="button button--primary" data-testid="save-group">
            Save
          </button>
        </div>
      </form>
    </Modal>
  );
}
