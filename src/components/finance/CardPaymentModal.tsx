import { useEffect, useId, useRef, useState } from 'react';
import { isValidDateKey, todayKey } from '../../domain/ledger';
import { validateCardPayment } from '../../domain/plans';
import type { CardView } from '../../hooks/useCards';
import { newId } from '../../lib/ids';
import { errorMessage } from '../../services/cloud/cloudErrors';
import { payCard, useFinance } from '../../store/financeStore';
import { showToast } from '../../store/toastStore';
import type { TransactionListItem } from '../../types/finance';
import { addMinor, formatMoney, parseAmount, toDecimalString } from '../../utils/money';
import { Modal } from '../Modal';

/**
 * Record (or edit) a card payment: choose the source account, enter the amount, confirm.
 * It lowers both balances and is never counted as another expense.
 */
export function CardPaymentModal({ isOpen, card, previous = null, onClose }: { isOpen: boolean; card: CardView; previous?: TransactionListItem | null; onClose: () => void }) {
  const accounts = useFinance((s) => s.accounts);
  const sources = accounts.filter((a) => a.kind !== 'credit_card' && (a.archivedAt === null || a.id === previous?.primary?.accountId));
  const c = card.account.currency;
  // When editing, this payment's own amount is owed again for the check.
  const owed = previous?.counter ? addMinor(card.summary.outstandingMinor, previous.counter.amountMinor) : card.summary.outstandingMinor;
  const [fromId, setFromId] = useState('');
  const [amount, setAmount] = useState('');
  const [fromAmount, setFromAmount] = useState('');
  const [date, setDate] = useState(todayKey());
  const [notes, setNotes] = useState('');
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const ids = useRef({ tx: previous?.id ?? newId(), op: newId(), key: '' });
  const fid = useId();

  useEffect(() => {
    if (!isOpen) return;
    setFromId(previous?.primary?.accountId ?? sources.find((a) => a.kind === 'bank' && a.currency === c)?.id ?? sources[0]?.id ?? '');
    setAmount(previous?.counter ? toDecimalString(previous.counter.amountMinor, c) : owed > 0 ? toDecimalString(owed, c) : '');
    setFromAmount(previous?.primary ? toDecimalString(Math.abs(previous.primary.amountMinor), previous.primary.currency) : '');
    setDate(previous?.occurredOn ?? todayKey());
    setNotes(previous?.notes ?? '');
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
    if (problem || !source || !parsed.ok) return setError(problem);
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
      setError(errorMessage(cause));
      setConfirming(false);
    } finally {
      setBusy(false);
    }
  };

  const id = (n: string) => `${fid}-${n}`;
  return (
    <Modal isOpen={isOpen} onClose={onClose} title={previous ? 'Edit card payment' : `Pay ${card.account.name}`} description={`Outstanding: ${formatMoney(Math.max(0, owed), c)}. Partial or full payments; not more than what is owed.`} placement="top">
      <form
        className="form"
        onSubmit={(event) => {
          event.preventDefault();
          void save();
        }}
        noValidate
      >
        <div className="field">
          <label htmlFor={id('from')} className="field__label">
            Pay from
          </label>
          <select id={id('from')} className="field__input field__select" value={fromId} onChange={(e) => (setFromId(e.target.value), setConfirming(false))} data-testid="pay-from">
            {sources.length === 0 && <option value="">No cash or bank account</option>}
            {sources.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name} · {formatMoney(a.balanceMinor, a.currency)}
              </option>
            ))}
          </select>
        </div>
        <div className="field">
          <label htmlFor={id('amount')} className="field__label">
            Amount ({c})
          </label>
          <input id={id('amount')} className="field__input" inputMode="decimal" value={amount} onChange={(e) => (setAmount(e.target.value), setConfirming(false))} data-autofocus data-testid="pay-amount" />
          {owed > 0 && (
            <button type="button" className="link-button" onClick={() => (setAmount(toDecimalString(owed, c)), setConfirming(false))}>
              Pay full {formatMoney(owed, c)}
            </button>
          )}
        </div>
        {cross && source && (
          <div className="field">
            <label htmlFor={id('fromAmount')} className="field__label">
              Amount taken from {source.name} ({source.currency})
            </label>
            <input id={id('fromAmount')} className="field__input" inputMode="decimal" value={fromAmount} onChange={(e) => (setFromAmount(e.target.value), setConfirming(false))} />
          </div>
        )}
        <div className="field">
          <label htmlFor={id('date')} className="field__label">
            Date
          </label>
          <input id={id('date')} type="date" className="field__input" value={date} onChange={(e) => setDate(e.target.value)} />
        </div>
        <div className="field">
          <label htmlFor={id('notes')} className="field__label">
            Notes (optional)
          </label>
          <input id={id('notes')} className="field__input" maxLength={1000} value={notes} onChange={(e) => setNotes(e.target.value)} />
        </div>
        {confirming && source && parsed.ok && (
          <p className="inline-note" role="status" data-testid="pay-confirm-text">
            {formatMoney(parsedFrom?.ok ? parsedFrom.amountMinor : parsed.amountMinor, source.currency)} leaves {source.name}; {card.account.name} owes {formatMoney(Math.max(0, owed - parsed.amountMinor), c)} after this. Not counted as spending.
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
