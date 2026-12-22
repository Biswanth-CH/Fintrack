import { useEffect, useId, useRef, useState } from 'react';
import { isValidDateKey, todayKey } from '../../domain/ledger';
import { newId } from '../../lib/ids';
import { errorMessage } from '../../services/cloud/cloudErrors';
import { addContribution } from '../../store/financeStore';
import { showToast } from '../../store/toastStore';
import type { SavingsGoal, TransactionListItem } from '../../types/finance';
import { celebrate } from '../../utils/celebrate';
import { formatMoney, parseAmount, toDecimalString } from '../../utils/money';
import { Modal } from '../Modal';

/**
 * Adds money to a goal (or takes it out). With `transaction`, the contribution is linked to that
 * income / transfer and stops counting if the transaction is deleted.
 */
export function ContributionModal({ isOpen, goal, transaction = null, onClose }: { isOpen: boolean; goal: SavingsGoal | null; transaction?: TransactionListItem | null; onClose: () => void }) {
  const [direction, setDirection] = useState<'add' | 'withdraw'>('add');
  const [amount, setAmount] = useState('');
  const [date, setDate] = useState(todayKey());
  const [note, setNote] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const ids = useRef({ id: newId(), key: '' });
  const fid = useId();

  useEffect(() => {
    if (!isOpen || !goal) return;
    setDirection('add');
    const side = transaction?.counter ?? transaction?.primary ?? null;
    setAmount(side && side.currency === goal.currency ? toDecimalString(Math.abs(side.amountMinor), goal.currency) : '');
    setDate(transaction?.occurredOn ?? todayKey());
    setNote(transaction?.description ?? '');
    setError(null);
  }, [isOpen, goal, transaction]);

  if (!goal) return null;

  const save = async () => {
    const parsed = parseAmount(amount, goal.currency);
    if (!parsed.ok) return setError(parsed.error);
    if (!isValidDateKey(date)) return setError('Choose a valid date.');
    const signed = direction === 'add' ? parsed.amountMinor : -parsed.amountMinor;
    if (signed < 0 && -signed > goal.savedMinor) return setError(`You can take out at most ${formatMoney(goal.savedMinor, goal.currency)}.`);
    const key = JSON.stringify([signed, date, note]);
    if (ids.current.key !== key) ids.current = { id: newId(), key };
    setBusy(true);
    try {
      await addContribution({ id: ids.current.id, goalId: goal.id, amountMinor: signed, occurredOn: date, note: note.trim(), transactionId: transaction?.id ?? null });
      ids.current = { id: newId(), key: '' };
      const reached = goal.savedMinor < goal.targetMinor && goal.savedMinor + signed >= goal.targetMinor;
      if (reached) celebrate();
      showToast(reached ? `${goal.name} reached. Well done!` : direction === 'add' ? `Added to ${goal.name}` : `Taken from ${goal.name}`);
      onClose();
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setBusy(false);
    }
  };

  const id = (n: string) => `${fid}-${n}`;
  return (
    <Modal isOpen={isOpen} onClose={onClose} title={transaction ? `Count toward ${goal.name}` : `Update ${goal.name}`} description={transaction ? 'Links this transaction to the goal. If you delete the transaction, it stops counting.' : undefined} placement="top">
      <form
        className="form"
        onSubmit={(event) => {
          event.preventDefault();
          void save();
        }}
        noValidate
      >
        {!transaction && (
          <div className="segmented" role="radiogroup" aria-label="Add or take out">
            {(['add', 'withdraw'] as const).map((value) => (
              <button key={value} type="button" role="radio" aria-checked={direction === value} className={`segmented__option${direction === value ? ' is-active' : ''}`} onClick={() => setDirection(value)}>
                {value === 'add' ? 'Add money' : 'Take out'}
              </button>
            ))}
          </div>
        )}
        <div className="field">
          <label htmlFor={id('amount')} className="field__label">
            Amount ({goal.currency})
          </label>
          <input id={id('amount')} className="field__input" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} data-autofocus data-testid="contribution-amount" />
        </div>
        <div className="field">
          <label htmlFor={id('date')} className="field__label">
            Date
          </label>
          <input id={id('date')} type="date" className="field__input" value={date} onChange={(e) => setDate(e.target.value)} />
        </div>
        <div className="field">
          <label htmlFor={id('note')} className="field__label">
            Note (optional)
          </label>
          <input id={id('note')} className="field__input" maxLength={200} value={note} onChange={(e) => setNote(e.target.value)} />
        </div>
        {error && (
          <p className="inline-alert" role="alert">
            {error}
          </p>
        )}
        <div className="modal__actions">
          <button type="button" className="button button--ghost" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="button button--primary" disabled={busy} data-testid="contribution-save">
            {busy ? 'Saving…' : 'Save'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
