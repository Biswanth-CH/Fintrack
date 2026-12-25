import { useEffect, useId, useRef, useState } from 'react';
import { inPaymentOrder, isValidDateKey, todayKey } from '../../domain/ledger';
import { validateCardPayment } from '../../domain/plans';
import type { CardView } from '../../hooks/useCards';
import { newId } from '../../lib/ids';
import { errorMessage } from '../../services/cloud/cloudErrors';
import { payCard, useFinance } from '../../store/financeStore';
import { useUiPreferences } from '../../store/uiPreferencesStore';
import { showToast } from '../../store/toastStore';
import type { TransactionListItem } from '../../types/finance';
import { addMinor, formatMoney, parseAmount, toDecimalString } from '../../utils/money';
import { Modal } from '../Modal';
import { DateField } from '../ui/DateField';
import { AccountCarousel } from './AccountPicker';
import { refuse } from '../../utils/shake';
import { WalletCards } from 'lucide-react';
import { EmptyNote } from '../EmptyNote';
import { AmountInput } from '../ui/AmountInput';
import { Req } from '../ui/Req';
import { useClearOnChange } from '../../hooks/useClearOnChange';

/**
 * Record (or edit) a card payment: choose the source account, enter the amount, confirm.
 * It lowers both balances and is never counted as another expense.
 */
export function CardPaymentModal({ isOpen, card, previous = null, onClose }: { isOpen: boolean; card: CardView; previous?: TransactionListItem | null; onClose: () => void }) {
  const accounts = useFinance((s) => s.accounts);
  const cardOrder = useUiPreferences((p) => p.accountOrder);
  const sources = inPaymentOrder(accounts.filter((a) => a.kind !== 'credit_card' && (a.archivedAt === null || a.id === previous?.primary?.accountId)), cardOrder);
  const c = card.account.currency;
  // When editing, this payment's own amount is owed again for the check.
  const owed = previous?.counter ? addMinor(card.summary.outstandingMinor, previous.counter.amountMinor) : card.summary.outstandingMinor;
  const [fromId, setFromId] = useState('');
  const [amount, setAmount] = useState('');
  const [fromAmount, setFromAmount] = useState('');
  const [date, setDate] = useState(todayKey());
  // Not asked for any more; notes saved earlier are kept.
  const notes = previous?.notes ?? '';
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useClearOnChange({ fromId, amount, fromAmount, date }, () => setError(null));
  const [busy, setBusy] = useState(false);
  const ids = useRef({ tx: previous?.id ?? newId(), op: newId(), key: '' });
  const fid = useId();

  useEffect(() => {
    if (!isOpen) return;
    setFromId(previous?.primary?.accountId ?? sources.find((a) => a.kind === 'bank' && a.currency === c)?.id ?? sources[0]?.id ?? '');
    setAmount(previous?.counter ? toDecimalString(previous.counter.amountMinor, c) : owed > 0 ? toDecimalString(owed, c) : '');
    setFromAmount(previous?.primary ? toDecimalString(Math.abs(previous.primary.amountMinor), previous.primary.currency) : '');
    setDate(previous?.occurredOn ?? todayKey());
    setConfirming(false);
    setError(null);
  }, [isOpen]);

  const source = accounts.find((a) => a.id === fromId);
  const cross = Boolean(source && source.currency !== c);
  const parsed = parseAmount(amount, c);
  const parsedFrom = cross && source ? parseAmount(fromAmount, source.currency) : null;

  const check = (): string | null => {
    if (!source) return 'Choose the account you paid from.';
    if (!parsed.ok) return parsed.error;
    if (parsedFrom && !parsedFrom.ok) return parsedFrom.error === 'Enter an amount.' ? `Enter how much ${source.currency} left ${source.name}.` : parsedFrom.error;
    if (!isValidDateKey(date)) return 'Choose a valid date.';
    return validateCardPayment(parsed.amountMinor, owed);
  };

  const save = async () => {
    const problem = check();
    if (problem || !source || !parsed.ok) return setError(refuse(problem));
    if (!confirming) return setConfirming(true);
    const payment = { cardId: card.account.id, fromAccountId: source.id, amountMinor: parsed.amountMinor, fromAmountMinor: parsedFrom?.ok ? parsedFrom.amountMinor : null, occurredOn: date, notes };
    const key = JSON.stringify(payment);
    if (ids.current.key !== key) ids.current = { ...ids.current, op: newId(), key };
    setBusy(true);
    try {
      await payCard(ids.current.tx, payment, previous, ids.current.op);
      if (!previous) ids.current = { tx: newId(), op: newId(), key: '' };
      showToast(previous ? 'Payment updated' : 'Payment recorded');
      onClose();
    } catch (cause) {
      setError(refuse(errorMessage(cause)));
      setConfirming(false);
    } finally {
      setBusy(false);
    }
  };

  const id = (n: string) => `${fid}-${n}`;
  return (
    <Modal isOpen={isOpen} onClose={onClose} title={previous ? 'Edit card payment' : `Pay ${card.account.name}`} description={`Outstanding: ${formatMoney(Math.max(0, owed), c)}`} placement="top">
      <form
        className="form"
        onSubmit={(event) => {
          event.preventDefault();
          void save();
        }}
        noValidate
      >
        <div className="field">
          <span className="field__label" id={id('from')}>
            Pay from<Req />
          </span>
          {sources.length === 0 ? (
            <EmptyNote row icon={WalletCards} text="No cash or bank account yet. Add one first." />
          ) : (
            <AccountCarousel accounts={sources} selectedId={fromId || null} onSelect={(next) => (setFromId(next), setConfirming(false))} labelledBy={id('from')} testId="pay-from" />
          )}
        </div>
        <div className="field">
          <label htmlFor={id('amount')} className="field__label">
            Amount ({c})<Req />
          </label>
          <AmountInput id={id('amount')} className="field__input" value={amount} onValue={(text) => (setAmount(text), setConfirming(false))} data-autofocus data-testid="pay-amount" />
          {owed > 0 && (
            <button type="button" className="link-button" onClick={() => (setAmount(toDecimalString(owed, c)), setConfirming(false))}>
              Pay full {formatMoney(owed, c)}
            </button>
          )}
        </div>
        {cross && source && (
          <div className="field">
            <label htmlFor={id('fromAmount')} className="field__label">
              Amount taken from {source.name} ({source.currency})<Req />
            </label>
            <AmountInput id={id('fromAmount')} className="field__input" value={fromAmount} onValue={(text) => (setFromAmount(text), setConfirming(false))} />
          </div>
        )}
        <div className="field">
          <label htmlFor={id('date')} className="field__label">
            Date<Req />
          </label>
          <DateField id={id('date')} value={date} onChange={setDate} />
        </div>
        {confirming && source && parsed.ok && (
          <p className="inline-note" role="status" data-testid="pay-confirm-text">
            {formatMoney(parsedFrom?.ok ? parsedFrom.amountMinor : parsed.amountMinor, source.currency)} from {source.name}. {card.account.name} will owe {formatMoney(Math.max(0, owed - parsed.amountMinor), c)}.
          </p>
        )}
        {error && (
          <p className="inline-alert" role="alert">
            {error}
          </p>
        )}
        <div className="modal__actions">
          <button type="button" className="button button--ghost" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="button button--primary" disabled={busy} data-testid="pay-save">
            {busy ? 'Saving…' : confirming ? 'Confirm payment' : 'Continue'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
