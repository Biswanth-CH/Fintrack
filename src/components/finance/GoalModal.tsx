import { useEffect, useId, useRef, useState } from 'react';
import { isValidDateKey, todayKey } from '../../domain/ledger';
import { newId } from '../../lib/ids';
import { errorMessage } from '../../services/cloud/cloudErrors';
import { saveGoal, useFinance } from '../../store/financeStore';
import { showToast } from '../../store/toastStore';
import type { SavingsGoal } from '../../types/finance';
import { parseAmount, toDecimalString } from '../../utils/money';
import { Modal } from '../Modal';
import { CurrencySelect } from './CurrencySelect';

/** Create or edit a savings goal: name, target, due date, current amount saved, optional account. */
export function GoalModal({ isOpen, goal, onClose, onSaved }: { isOpen: boolean; goal: SavingsGoal | null; onClose: () => void; onSaved?: (id: string) => void }) {
  const accounts = useFinance((s) => s.accounts);
  const baseCurrency = useFinance((s) => s.profile?.baseCurrency ?? 'INR');
  const [name, setName] = useState('');
  const [currency, setCurrency] = useState(baseCurrency);
  const [target, setTarget] = useState('');
  const [dueOn, setDueOn] = useState('');
  const [starting, setStarting] = useState('');
  const [accountId, setAccountId] = useState('');
  const [notes, setNotes] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const ids = useRef({ goal: newId(), op: newId(), key: '' });
  const fid = useId();

  useEffect(() => {
    if (!isOpen) return;
    setName(goal?.name ?? '');
    setCurrency(goal?.currency ?? baseCurrency);
    setTarget(goal ? toDecimalString(goal.targetMinor, goal.currency) : '');
    setDueOn(goal?.dueOn ?? '');
    setStarting('');
    setAccountId(goal?.accountId ?? '');
    setNotes(goal?.notes ?? '');
    setErrors({});
  }, [isOpen, goal, baseCurrency]);

  const save = async () => {
    const next: Record<string, string> = {};
    if (!name.trim()) next.name = 'Give the goal a name.';
    const parsedTarget = parseAmount(target, currency);
    if (!parsedTarget.ok) next.target = parsedTarget.error;
    const parsedStart = starting.trim() ? parseAmount(starting, currency, { allowZero: true }) : ({ ok: true, amountMinor: 0 } as const);
    if (!parsedStart.ok) next.starting = parsedStart.error;
    if (dueOn && !isValidDateKey(dueOn)) next.dueOn = 'Choose a valid date.';
    setErrors(next);
    if (Object.keys(next).length > 0 || !parsedTarget.ok || !parsedStart.ok) return;
    const input = {
      id: goal?.id ?? ids.current.goal,
      name: name.trim(),
      currency,
      targetMinor: parsedTarget.amountMinor,
      dueOn: dueOn || null,
      accountId: accountId || null,
      notes,
      startingMinor: goal ? 0 : parsedStart.amountMinor,
    };
    const key = JSON.stringify(input);
    if (ids.current.key !== key) ids.current = { ...ids.current, op: newId(), key };
    setBusy(true);
    try {
      await saveGoal(input, ids.current.op);
      showToast(goal ? 'Goal updated' : `${input.name} added`);
      if (!goal) {
        onSaved?.(input.id);
        ids.current = { goal: newId(), op: newId(), key: '' };
      }
      onClose();
    } catch (cause) {
      setErrors({ form: errorMessage(cause) });
    } finally {
      setBusy(false);
    }
  };

  const id = (n: string) => `${fid}-${n}`;
  const lockedCurrency = Boolean(goal && goal.savedMinor !== 0);
  return (
    <Modal isOpen={isOpen} onClose={onClose} title={goal ? 'Edit goal' : 'New savings goal'} placement="top">
      <form
        className="form"
        onSubmit={(event) => {
          event.preventDefault();
          void save();
        }}
        noValidate
      >
        <div className="field">
          <label htmlFor={id('name')} className="field__label">
            Goal name
          </label>
          <input id={id('name')} className="field__input" maxLength={60} value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Emergency fund" data-autofocus data-testid="goal-name" />
          {errors.name && <span className="field__error">{errors.name}</span>}
        </div>
        <div className="field-pair">
          <div className="field">
            <label htmlFor={id('target')} className="field__label">
              Target
            </label>
            <input id={id('target')} className="field__input" inputMode="decimal" value={target} onChange={(e) => setTarget(e.target.value)} data-testid="goal-target" />
            {errors.target && <span className="field__error">{errors.target}</span>}
          </div>
          <div className="field">
            <label htmlFor={id('currency')} className="field__label">
              Currency
            </label>
            <CurrencySelect id={id('currency')} value={currency} onChange={setCurrency} disabled={lockedCurrency} />
          </div>
        </div>
        {!goal && (
          <div className="field">
            <label htmlFor={id('starting')} className="field__label">
              Already saved (optional)
            </label>
            <input id={id('starting')} className="field__input" inputMode="decimal" value={starting} onChange={(e) => setStarting(e.target.value)} data-testid="goal-starting" />
            {errors.starting && <span className="field__error">{errors.starting}</span>}
          </div>
        )}
        <div className="field">
          <label htmlFor={id('due')} className="field__label">
            Due date (optional)
          </label>
          <input id={id('due')} type="date" className="field__input" min={goal ? undefined : todayKey()} value={dueOn} onChange={(e) => setDueOn(e.target.value)} data-testid="goal-due" />
          {errors.dueOn && <span className="field__error">{errors.dueOn}</span>}
        </div>
        <div className="field">
          <label htmlFor={id('account')} className="field__label">
            Saved in (optional)
          </label>
          <select id={id('account')} className="field__input field__select" value={accountId} onChange={(e) => setAccountId(e.target.value)}>
            <option value="">Not linked to an account</option>
            {accounts
              .filter((a) => a.archivedAt === null && a.kind !== 'credit_card')
              .map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name} · {a.currency}
                </option>
              ))}
          </select>
        </div>
        {errors.form && (
          <p className="inline-alert" role="alert">
            {errors.form}
          </p>
        )}
        <div className="modal__actions">
          <button type="button" className="button button--ghost" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="button button--primary" disabled={busy} data-testid="goal-save">
            {busy ? 'Saving…' : goal ? 'Save' : 'Add goal'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
