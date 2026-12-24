import { useEffect, useId, useRef, useState } from 'react';
import type { Category, CategoryKind } from '../../types/finance';
import { newId } from '../../lib/ids';
import { errorMessage } from '../../services/cloud/cloudErrors';
import { createCategory, deleteBudget, setBudget, updateCategory, useFinance } from '../../store/financeStore';
import { parseAmount, toDecimalString } from '../../utils/money';
import { Modal } from '../Modal';
import { iconFromName } from '../../utils/categoryLetter';
import { IconPicker } from './IconPicker';
import { CategoryBadge } from './icons';
import { refuse } from '../../utils/shake';
import { AmountInput } from '../ui/AmountInput';
import { Req } from '../ui/Req';
import { useClearOnChange } from '../../hooks/useClearOnChange';

interface CategoryModalProps {
  isOpen: boolean;
  kind: CategoryKind;
  /** The category being edited, or null for a new one. */
  category?: Category | null;
  existing: readonly Category[];
  onClose: () => void;
  onSaved: (category: Category) => void;
  /** Offers to put it under another category. */
  onMoveUnder?: () => void;
}

/** Add or edit a category: name, monthly limit (expenses), icon, description. */
export function CategoryModal({ isOpen, kind, category = null, existing, onClose, onSaved, onMoveUnder }: CategoryModalProps) {
  const budget = useFinance((s) => (category ? s.budgets.find((b) => b.categoryId === category.id) : undefined));
  const base = useFinance((s) => s.profile?.baseCurrency ?? 'INR');
  const currency = budget?.currency ?? base;
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  /** Null until one is picked: the category then goes by the first letter of its name. */
  const [picked, setPicked] = useState<string | null>(null);
  const icon = picked ?? iconFromName(name) ?? 'circle-ellipsis';
  const [limit, setLimit] = useState('');
  const [error, setError] = useState<string | null>(null);
  useClearOnChange({ name, description, limit }, () => setError(null));
  const [saving, setSaving] = useState(false);
  /** Set once a new category is saved, so a retry after a failed limit doesn't add it twice. */
  const created = useRef<Category | null>(null);
  const fid = useId();
  const latest = useRef({ category, budget });
  latest.current = { category, budget };
  const percentRule = budget?.rule.mode === 'percent' ? budget.rule : null;

  useEffect(() => {
    if (!isOpen) return;
    const { category: current, budget: currentBudget } = latest.current;
    created.current = null;
    setName(current?.name ?? '');
    setDescription(current?.description ?? '');
    setPicked(current?.icon ?? null);
    setLimit(currentBudget?.rule.mode === 'fixed' ? toDecimalString(currentBudget.rule.amountMinor, currentBudget.currency) : '');
    setError(null);
  }, [isOpen]);

  const submit = async () => {
    if (saving) return;
    const trimmed = name.trim();
    if (!trimmed) return setError(refuse('Give the category a name.'));
    if (trimmed.length > 40) return setError(refuse('Keep the name under 40 characters.'));
    const own = category?.id ?? created.current?.id;
    if (existing.some((c) => c.id !== own && c.kind === kind && c.archivedAt === null && c.name.toLowerCase() === trimmed.toLowerCase())) return setError(refuse('You already have a category with this name.'));
    const parsed = limit.trim() ? parseAmount(limit, currency) : null;
    if (parsed && !parsed.ok) return setError(refuse(parsed.error));
    setSaving(true);
    setError(null);
    try {
      let saved = category ?? created.current;
      if (!saved) {
        saved = await createCategory({ kind, name: trimmed, description, icon });
        created.current = saved;
      } else if (saved.name !== trimmed || saved.description !== description.trim() || saved.icon !== icon) {
        await updateCategory({ id: saved.id, name: trimmed, description, icon });
        saved = { ...saved, name: trimmed, description: description.trim(), icon };
      }
      if (kind === 'expense' && !percentRule) {
        const current = budget?.rule.mode === 'fixed' ? budget.rule.amountMinor : null;
        if (parsed?.ok && parsed.amountMinor !== current) await setBudget({ id: budget?.id ?? newId(), categoryId: saved.id, currency, rule: { mode: 'fixed', amountMinor: parsed.amountMinor } }, newId());
        else if (!parsed && budget) await deleteBudget(saved.id, newId());
      }
      onSaved(saved);
    } catch (cause) {
      setError(refuse(errorMessage(cause)));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal isOpen={isOpen} onClose={onClose} title={category ? 'Edit category' : `New ${kind} category`} placement="top">
      <form
        className="form"
        onSubmit={(event) => {
          event.preventDefault();
          event.stopPropagation(); // may sit inside another form (Add transaction)
          void submit();
        }}
        noValidate
      >
        <div className="field">
          <label htmlFor={`${fid}-name`} className="field__label">
            Name<Req />
          </label>
          <div className="field__with-badge">
            <CategoryBadge icon={icon} />
            <input id={`${fid}-name`} className="field__input" maxLength={40} value={name} onChange={(e) => setName(e.target.value)} data-autofocus data-testid="category-name" />
          </div>
        </div>
        {kind === 'expense' && (
          <div className="field">
            <label htmlFor={`${fid}-limit`} className="field__label">
              Monthly limit in {currency}
            </label>
            {percentRule ? (
              <p className="inline-note">{percentRule.basisPoints / 100}% of income. Change it in Budgets.</p>
            ) : (
              <AmountInput id={`${fid}-limit`} className="field__input" placeholder="No limit" value={limit} onValue={(text) => setLimit(text)} data-testid="category-limit" />
            )}
          </div>
        )}
        <IconPicker key={category?.id ?? 'new'} value={icon} name={name} isNew={!category} onChange={setPicked} />
        <div className="field">
          <label htmlFor={`${fid}-description`} className="field__label">
            Description
          </label>
          <input id={`${fid}-description`} className="field__input" maxLength={200} value={description} onChange={(e) => setDescription(e.target.value)} />
        </div>
        {category && onMoveUnder && (
          <button type="button" className="link-button" onClick={onMoveUnder} data-testid="to-subcategory">
            Make it a subcategory
          </button>
        )}
        {error && (
          <p className="inline-alert" role="alert">
            {error}
          </p>
        )}
        <div className="modal__actions modal__actions--sticky">
          <button type="button" className="button button--ghost" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="button button--primary" disabled={saving} data-testid="save-category">
            {saving ? 'Saving…' : category ? 'Save' : 'Add'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
