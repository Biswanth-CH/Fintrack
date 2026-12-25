import { useEffect, useId, useRef, useState } from 'react';
import { inPaymentOrder, isValidDateKey, todayKey } from '../../domain/ledger';
import { followProblem, type ShownGoal } from '../../domain/plans';
import { useGoals } from '../../hooks/useGoals';
import { newId } from '../../lib/ids';
import { errorMessage } from '../../services/cloud/cloudErrors';
import { saveGoal, useFinance } from '../../store/financeStore';
import { showToast } from '../../store/toastStore';
import { updateUiPreferences, useUiPreferences } from '../../store/uiPreferencesStore';
import { parseAmount, toDecimalString } from '../../utils/money';
import { Modal } from '../Modal';
import { DateField } from '../ui/DateField';
import { SettingsSwitch } from '../SettingsRow';
import { AccountCarousel } from './AccountPicker';
import { CurrencySelect } from './CurrencySelect';
import { refuse } from '../../utils/shake';
import { AmountInput } from '../ui/AmountInput';
import { Req } from '../ui/Req';
import { useClearOnChange } from '../../hooks/useClearOnChange';

/** Create or edit a savings goal: name, target, due date, current amount saved, optional account to follow. */
export function GoalModal({ isOpen, goal, onClose, onSaved }: { isOpen: boolean; goal: ShownGoal | null; onClose: () => void; onSaved?: (id: string) => void }) {
  const accounts = useFinance((s) => s.accounts);
  const baseCurrency = useFinance((s) => s.profile?.baseCurrency ?? 'INR');
  const [name, setName] = useState('');
  const [currency, setCurrency] = useState(baseCurrency);
  const [target, setTarget] = useState('');
  const [dueOn, setDueOn] = useState('');
  const [starting, setStarting] = useState('');
  const cardOrder = useUiPreferences((p) => p.accountOrder);
  const [accountId, setAccountId] = useState('');
  /** What was chosen for the account picked now. A newly picked one is followed unless switched off. */
  const [wanted, setWanted] = useState(true);
  const goals = useGoals();
  const [notes, setNotes] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  useClearOnChange({ name, target, starting, dueOn }, (field) => setErrors((all) => (all[field] ? Object.fromEntries(Object.entries(all).filter(([key]) => key !== field)) : all)));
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
    setWanted(!goal?.accountId || goal.follows !== null);
    setNotes(goal?.notes ?? '');
    setErrors({});
  }, [isOpen, goal, baseCurrency]);

  const account = accounts.find((each) => each.id === accountId);
  const problem = account ? followProblem(account, goal?.id ?? null, currency, goals) : null;
  const follow = account !== undefined && problem === null && wanted;

  const save = async () => {
    const next: Record<string, string> = {};
    if (!name.trim()) next.name = 'Give the goal a name.';
    const parsedTarget = parseAmount(target, currency);
    if (!parsedTarget.ok) next.target = parsedTarget.error;
    const parsedStart = !follow && starting.trim() ? parseAmount(starting, currency, { allowZero: true }) : ({ ok: true, amountMinor: 0 } as const);
    if (!parsedStart.ok) next.starting = parsedStart.error;
    if (dueOn && !isValidDateKey(dueOn)) next.dueOn = 'Choose a valid date.';
    setErrors(refuse(next));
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
      updateUiPreferences((p) => ({ followingGoalIds: [...p.followingGoalIds.filter((each) => each !== input.id), ...(follow ? [input.id] : [])] }));
      showToast(goal ? 'Goal updated' : `${input.name} added`);
      if (!goal) {
        onSaved?.(input.id);
        ids.current = { goal: newId(), op: newId(), key: '' };
      }
      onClose();
    } catch (cause) {
      setErrors(refuse({ form: errorMessage(cause) }));
    } finally {
      setBusy(false);
    }
  };

  const id = (n: string) => `${fid}-${n}`;
  const lockedCurrency = Boolean(goal && goal.byHandMinor !== 0);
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
            Goal name<Req />
          </label>
          <input id={id('name')} className="field__input" maxLength={60} value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Emergency fund" data-autofocus data-testid="goal-name" />
          {errors.name && <span className="field__error">{errors.name}</span>}
        </div>
        <div className="field-pair">
          <div className="field">
            <label htmlFor={id('target')} className="field__label">
              Target<Req />
            </label>
            <AmountInput id={id('target')} className="field__input" value={target} onValue={(text) => setTarget(text)} data-testid="goal-target" />
            {errors.target && <span className="field__error">{errors.target}</span>}
          </div>
          <div className="field">
            <label htmlFor={id('currency')} className="field__label">
              Currency<Req />
            </label>
            <CurrencySelect id={id('currency')} value={currency} onChange={setCurrency} disabled={lockedCurrency} />
          </div>
        </div>
        {!goal && !follow && (
          <div className="field">
            <label htmlFor={id('starting')} className="field__label">
              Already saved
            </label>
            <AmountInput id={id('starting')} className="field__input" value={starting} onValue={(text) => setStarting(text)} data-testid="goal-starting" />
            {errors.starting && <span className="field__error">{errors.starting}</span>}
          </div>
        )}
        <div className="field">
          <label htmlFor={id('due')} className="field__label">
            Due date
          </label>
          <DateField id={id('due')} optional min={goal ? undefined : todayKey()} value={dueOn} onChange={setDueOn} testId="goal-due" />
          {errors.dueOn && <span className="field__error">{errors.dueOn}</span>}
        </div>
        <div className="field">
          <span className="field__label" id={id('account')}>
            Account
          </span>
          <AccountCarousel
            accounts={inPaymentOrder(accounts.filter((a) => (a.archivedAt === null || a.id === goal?.accountId) && a.kind !== 'credit_card'), cardOrder)}
            selectedId={accountId || null}
            onSelect={(next) => {
              setAccountId(next);
              setWanted(next !== goal?.accountId || goal.follows !== null);
            }}
            labelledBy={id('account')}
            noneLabel="Not linked to an account"
            testId="goal-account"
          />
          {account && <SettingsSwitch label="Follow its balance" hint={problem ?? (follow ? `Saved is what ${account.name} holds` : 'You add money by hand')} checked={follow} disabled={problem !== null} onChange={setWanted} testId="goal-follow" />}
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
            {busy ? 'Saving…' : goal ? 'Save' : 'Add'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
