import { useEffect, useId, useRef, useState } from 'react';
import { budgetLimit } from '../../domain/plans';
import { newId } from '../../lib/ids';
import { errorMessage } from '../../services/cloud/cloudErrors';
import { deleteBudget, setBudget } from '../../store/financeStore';
import { showToast } from '../../store/toastStore';
import type { Category, CategoryBudget } from '../../types/finance';
import type { MinorUnits } from '../../types/money';
import { formatMoney, parseAmount, parsePercentToBasisPoints, toDecimalString } from '../../utils/money';
import { Modal } from '../Modal';

export type BudgetDraftResult = { ok: true; rule: CategoryBudget['rule'] } | { ok: false; error: string };

/** Parses the budget form: a fixed amount or a percentage of monthly income. */
export function parseBudgetDraft(mode: 'fixed' | 'percent', text: string, currency: string): BudgetDraftResult {
  if (mode === 'fixed') {
    const parsed = parseAmount(text, currency);
    return parsed.ok ? { ok: true, rule: { mode: 'fixed', amountMinor: parsed.amountMinor } } : { ok: false, error: parsed.error };
  }
  const parsed = parsePercentToBasisPoints(text);
  return parsed.ok ? { ok: true, rule: { mode: 'percent', basisPoints: parsed.basisPoints } } : { ok: false, error: parsed.error };
}

/** "₹10,000 – 10% of monthly income" (percent budgets say the amount is calculated). */
export function describeRule(rule: CategoryBudget['rule'], currency: string, monthIncomeMinor: MinorUnits): string {
  const fake: CategoryBudget = { id: '', userId: '', categoryId: '', currency, rule, version: 1, createdAt: '', updatedAt: '' };
  const limit = formatMoney(budgetLimit(fake, monthIncomeMinor), currency);
  if (rule.mode === 'fixed') {
    if (monthIncomeMinor <= 0) return `${limit} fixed`;
    const share = Number((BigInt(rule.amountMinor) * 10000n) / BigInt(monthIncomeMinor)) / 100;
    return `${limit} – ${share.toFixed(share < 10 ? 1 : 0).replace(/\.0$/, '')}% of monthly income`;
  }
  return `${limit} – ${rule.basisPoints / 100}% of monthly income (calculated, changes with income)`;
}

interface BudgetModalProps {
  isOpen: boolean;
  category: Category;
  budget: CategoryBudget | null;
  /** Currency for a new budget (the base currency). */
  currency: string;
  monthIncomeMinor: MinorUnits;
  onClose: () => void;
}

/** Set, change or remove one category's monthly budget. Edits never touch past transactions. */
export function BudgetModal({ isOpen, category, budget, currency: defaultCurrency, monthIncomeMinor, onClose }: BudgetModalProps) {
  const currency = budget?.currency ?? defaultCurrency;
  const [mode, setMode] = useState<'fixed' | 'percent'>('fixed');
  const [text, setText] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const op = useRef({ id: newId(), key: '' });
  const inputId = useId();

  useEffect(() => {
    if (!isOpen) return;
    setMode(budget?.rule.mode ?? 'fixed');
    setText(budget ? (budget.rule.mode === 'fixed' ? toDecimalString(budget.rule.amountMinor, currency) : String(budget.rule.basisPoints / 100)) : '');
    setError(null);
  }, [isOpen, budget, currency]);

  const preview = text.trim() ? parseBudgetDraft(mode, text, currency) : null;

  const save = async () => {
    const parsed = parseBudgetDraft(mode, text, currency);
    if (!parsed.ok) return setError(parsed.error);
    const key = JSON.stringify(parsed.rule);
    if (op.current.key !== key) op.current = { id: newId(), key };
    setBusy(true);
    try {
      await setBudget({ id: budget?.id ?? newId(), categoryId: category.id, currency, rule: parsed.rule }, op.current.id);
      op.current = { id: newId(), key: '' };
      showToast(`${category.name} budget saved`);
      onClose();
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    setBusy(true);
    try {
      await deleteBudget(category.id, newId());
      showToast(`${category.name} budget removed`);
      onClose();
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal isOpen={isOpen} onClose={onClose} title={`${category.name} budget`} description="A monthly limit for this category across all your accounts." placement="top">
      <form
        className="form"
        onSubmit={(event) => {
          event.preventDefault();
          void save();
        }}
        noValidate
      >
        <div className="segmented" role="radiogroup" aria-label="Budget type">
          {(['fixed', 'percent'] as const).map((value) => (
            <button key={value} type="button" role="radio" aria-checked={mode === value} className={`segmented__option${mode === value ? ' is-active' : ''}`} onClick={() => setMode(value)} data-testid={`budget-mode-${value}`}>
              {value === 'fixed' ? `Fixed ${currency}` : '% of income'}
            </button>
          ))}
        </div>
        <div className="field">
          <label htmlFor={inputId} className="field__label">
            {mode === 'fixed' ? `Monthly limit (${currency})` : 'Percentage of monthly income'}
          </label>
          <input id={inputId} className="field__input" inputMode="decimal" value={text} onChange={(e) => setText(e.target.value)} placeholder={mode === 'fixed' ? '10000' : '10'} data-autofocus data-testid="budget-input" />
          {preview?.ok && <span className="field__hint" data-testid="budget-preview">{describeRule(preview.rule, currency, monthIncomeMinor)}</span>}
          {mode === 'percent' && <span className="field__hint">Uses this month’s income ({formatMoney(monthIncomeMinor, currency)}); transfers and card payments never count.</span>}
        </div>
        {error && (
          <p className="inline-alert" role="alert">
            {error}
          </p>
        )}
        <div className="modal__actions">
          {budget ? (
            <button type="button" className="button button--ghost" onClick={() => void remove()} disabled={busy}>
              Remove budget
            </button>
          ) : (
            <button type="button" className="button button--ghost" onClick={onClose}>
              Cancel
            </button>
          )}
          <button type="submit" className="button button--primary" disabled={busy} data-testid="budget-save">
            {busy ? 'Saving…' : 'Save'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
