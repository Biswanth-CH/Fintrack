import { useEffect, useId, useRef, useState } from 'react';
import { canChangeCurrency, canRemoveAccount, type AccountWithBalance } from '../../domain/ledger';
import { withAccountStyle, type AccountStyle } from '../../domain/uiPreferences';
import { newId } from '../../lib/ids';
import { errorMessage } from '../../services/cloud/cloudErrors';
import { adjustBalance, removeAccount, updateAccount } from '../../store/financeStore';
import { showToast } from '../../store/toastStore';
import { updateUiPreferences } from '../../store/uiPreferencesStore';
import { formatMoney, parseAmount, subtractMinor, toDecimalString } from '../../utils/money';
import { ConfirmDialog } from '../ConfirmDialog';
import { Modal } from '../Modal';
import { useAccountStyle } from './BankCard';
import { CardLook } from './CardLook';
import { CurrencySelect } from './CurrencySelect';

/** Account actions, shared by the account's own page and the swipe actions in Accounts. */
interface AccountModalProps {
  account: AccountWithBalance;
  isOpen: boolean;
  onClose: () => void;
}

/** Keeps how an account's card looks (with the person's other screen settings, not in the ledger). */
export function saveAccountStyle(id: string, look: AccountStyle): void {
  updateUiPreferences((p) => ({ accountStyles: withAccountStyle(p.accountStyles, id, look) }));
}

/** Parses a balance that may be negative (an overdrawn account). */
function parseSignedAmount(text: string, currency: string) {
  const trimmed = text.trim();
  const negative = /^[-−]/.test(trimmed);
  const parsed = parseAmount(negative ? trimmed.slice(1) : trimmed, currency, { allowZero: true });
  return parsed.ok ? { ok: true as const, amountMinor: negative ? -parsed.amountMinor : parsed.amountMinor } : parsed;
}

export function EditAccountModal({ account, isOpen, onClose }: AccountModalProps) {
  const [name, setName] = useState('');
  const [currency, setCurrency] = useState(account.currency);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const fid = useId();
  const savedLook = useAccountStyle(account.id);
  const [look, setLook] = useState(savedLook);
  const latest = useRef({ account, savedLook });
  latest.current = { account, savedLook };
  useEffect(() => {
    if (!isOpen) return;
    setLook(latest.current.savedLook);
    setName(latest.current.account.name);
    setCurrency(latest.current.account.currency);
    setError(null);
  }, [isOpen]);

  const save = async () => {
    if (!name.trim()) return setError('Give the account a name.');
    setBusy(true);
    try {
      if (name.trim() !== account.name || currency !== account.currency) await updateAccount({ id: account.id, name, currency, expectedVersion: account.version }, newId());
      saveAccountStyle(account.id, look);
      onClose();
      showToast('Account updated');
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal isOpen={isOpen} onClose={onClose} title="Edit account" placement="top">
      <form
        className="form"
        onSubmit={(event) => {
          event.preventDefault();
          void save();
        }}
      >
        <CardLook account={{ ...account, name: name.trim() || account.name }} look={look} onChange={setLook} label="Balance" value={formatMoney(account.balanceMinor, account.currency)} />
        <div className="field">
          <label htmlFor={`${fid}-name`} className="field__label">
            Name
          </label>
          <input id={`${fid}-name`} className="field__input" maxLength={60} value={name} onChange={(e) => setName(e.target.value)} data-testid="edit-account-name" />
        </div>
        <div className="field">
          <label htmlFor={`${fid}-currency`} className="field__label">
            Currency
          </label>
          <CurrencySelect id={`${fid}-currency`} value={currency} onChange={setCurrency} disabled={!canChangeCurrency(account)} />
          <span className="field__hint">
            {canChangeCurrency(account)
              ? 'You can change the currency until the account has its first transaction.'
              : 'This account already has transactions recorded in its currency, so the currency is locked. To use another currency, add a new account and transfer the money.'}
          </span>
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
          <button type="submit" className="button button--primary" disabled={busy} data-testid="save-account">
            {busy ? 'Saving…' : 'Save'}
          </button>
        </div>
      </form>
    </Modal>
  );
}

export function AdjustBalanceModal({ account, isOpen, onClose }: AccountModalProps) {
  const [balance, setBalance] = useState('');
  const [note, setNote] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const operation = useRef({ id: newId(), key: '' });
  const fid = useId();
  const latest = useRef(account);
  latest.current = account;
  useEffect(() => {
    if (!isOpen) return;
    setBalance(toDecimalString(latest.current.balanceMinor, latest.current.currency));
    setNote('');
    setError(null);
  }, [isOpen]);
  const parsed = isOpen ? parseSignedAmount(balance, account.currency) : null;

  const save = async () => {
    const next = parseSignedAmount(balance, account.currency);
    if (!next.ok) return setError(next.error);
    if (next.amountMinor === account.balanceMinor) return setError('That is already the balance.');
    const key = `${next.amountMinor}|${note}`;
    if (operation.current.key !== key) operation.current = { id: newId(), key };
    setBusy(true);
    try {
      await adjustBalance(account.id, next.amountMinor, note.trim(), operation.current.id);
      operation.current = { id: newId(), key: '' };
      onClose();
      showToast('Balance adjusted');
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal isOpen={isOpen} onClose={onClose} title="Adjust balance" description="Enter what the account actually holds. FinTrack records the difference as a balance adjustment, so your history stays complete." placement="top">
      <form
        className="form"
        onSubmit={(event) => {
          event.preventDefault();
          void save();
        }}
      >
        <div className="field">
          <label htmlFor={`${fid}-balance`} className="field__label">
            Actual balance ({account.currency})
          </label>
          <input id={`${fid}-balance`} className="field__input" inputMode="decimal" value={balance} onChange={(e) => setBalance(e.target.value)} data-autofocus data-testid="adjust-input" />
          {parsed?.ok && parsed.amountMinor !== account.balanceMinor && (
            <span className="field__hint">
              Adjustment: {parsed.amountMinor > account.balanceMinor ? '+' : '−'}
              {formatMoney(Math.abs(subtractMinor(parsed.amountMinor, account.balanceMinor)), account.currency)}
            </span>
          )}
        </div>
        <div className="field">
          <label htmlFor={`${fid}-note`} className="field__label">
            Note (optional)
          </label>
          <input id={`${fid}-note`} className="field__input" maxLength={200} placeholder="e.g. Matched bank statement" value={note} onChange={(e) => setNote(e.target.value)} />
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
          <button type="submit" className="button button--primary" disabled={busy} data-testid="save-adjustment">
            {busy ? 'Saving…' : 'Record adjustment'}
          </button>
        </div>
      </form>
    </Modal>
  );
}

/** Why an account or card can't be removed right now, or null when it can. */
export function removalBlock(account: AccountWithBalance): string | null {
  const removal = canRemoveAccount(account);
  if (removal.allowed) return null;
  return account.kind === 'credit_card' && account.balanceMinor < 0 ? 'Pay off the card before removing it.' : removal.reason;
}

export function RemoveAccountDialog({ account, isOpen, onClose, onRemoved }: AccountModalProps & { onRemoved?: () => void }) {
  const removal = canRemoveAccount(account);
  const isCard = account.kind === 'credit_card';
  const confirm = async () => {
    onClose();
    try {
      const outcome = await removeAccount(account.id, newId());
      showToast(outcome === 'archived' ? `${account.name} removed. Its history is kept.` : `${account.name} deleted`);
      onRemoved?.();
    } catch (cause) {
      showToast(errorMessage(cause), 'error');
    }
  };
  return (
    <ConfirmDialog
      isOpen={isOpen}
      title={`Remove ${account.name}?`}
      description={
        removal.allowed && removal.outcome === 'archive'
          ? `It disappears from your ${isCard ? 'cards' : 'accounts'} and forms. Its past transactions stay in your history and reports.`
          : `This ${isCard ? 'card' : 'account'} has no activity, so it will be deleted.`
      }
      confirmLabel="Remove"
      destructive
      onCancel={onClose}
      onConfirm={() => void confirm()}
    />
  );
}
