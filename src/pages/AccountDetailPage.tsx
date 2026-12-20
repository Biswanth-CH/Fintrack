import { useId, useRef, useState } from 'react';
import { Archive, Pencil, Scale, Trash2, WalletCards } from 'lucide-react';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { EmptyState } from '../components/EmptyState';
import { CurrencySelect } from '../components/finance/CurrencySelect';
import { ACCOUNT_KIND_LABEL, AccountIcon } from '../components/finance/icons';
import { PageHeader } from '../components/finance/PageHeader';
import { TransactionRow } from '../components/finance/TransactionRow';
import { Modal } from '../components/Modal';
import { SkeletonBlock } from '../components/ui/Skeleton';
import { AnimatedNumber } from '../components/ui/AnimatedNumber';
import { canChangeCurrency, canRemoveAccount } from '../domain/ledger';
import { useRecentForAccount } from '../hooks/useRecentForAccount';
import { newId } from '../lib/ids';
import { errorMessage } from '../services/cloud/cloudErrors';
import { adjustBalance, removeAccount, updateAccount, useFinance } from '../store/financeStore';
import { showToast } from '../store/toastStore';
import { formatMoney, parseAmount, subtractMinor, toDecimalString } from '../utils/money';
import type { PageProps } from './pageProps';

/** Parses a balance that may be negative (an overdrawn account). */
function parseSignedAmount(text: string, currency: string) {
  const trimmed = text.trim();
  const negative = /^[-−]/.test(trimmed);
  const parsed = parseAmount(negative ? trimmed.slice(1) : trimmed, currency, { allowZero: true });
  return parsed.ok ? { ok: true as const, amountMinor: negative ? -parsed.amountMinor : parsed.amountMinor } : parsed;
}

export function AccountDetailPage({ id, navigate, goBack }: PageProps & { id: string }) {
  const account = useFinance((s) => s.accounts.find((a) => a.id === id));
  const status = useFinance((s) => s.status);
  const { items, error } = useRecentForAccount(id);
  const [editOpen, setEditOpen] = useState(false);
  const [adjustOpen, setAdjustOpen] = useState(false);
  const [removeOpen, setRemoveOpen] = useState(false);
  const [draftName, setDraftName] = useState('');
  const [draftCurrency, setDraftCurrency] = useState('INR');
  const [draftBalance, setDraftBalance] = useState('');
  const [draftNote, setDraftNote] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const adjustOp = useRef({ id: newId(), key: '' });
  const nameId = useId();
  const currencyId = useId();
  const balanceId = useId();
  const noteId = useId();

  if (!account) {
    return (
      <div className="page">
        <PageHeader title="Account" onBack={goBack} />
        {status === 'loading' ? <SkeletonBlock height={120} /> : <EmptyState icon={<WalletCards size={28} aria-hidden="true" />} title="Account not found" message="It may have been removed on another device." />}
      </div>
    );
  }

  const removal = canRemoveAccount(account);
  const archived = account.archivedAt !== null;

  const saveEdit = async () => {
    if (!draftName.trim()) return setFormError('Give the account a name.');
    setBusy(true);
    try {
      await updateAccount({ id: account.id, name: draftName, currency: draftCurrency, expectedVersion: account.version }, newId());
      setEditOpen(false);
      showToast('Account updated');
    } catch (cause) {
      setFormError(errorMessage(cause));
    } finally {
      setBusy(false);
    }
  };

  const saveAdjustment = async () => {
    const parsed = parseSignedAmount(draftBalance, account.currency);
    if (!parsed.ok) return setFormError(parsed.error);
    if (parsed.amountMinor === account.balanceMinor) return setFormError('That is already the balance.');
    const key = `${parsed.amountMinor}|${draftNote}`;
    if (adjustOp.current.key !== key) adjustOp.current = { id: newId(), key };
    setBusy(true);
    try {
      await adjustBalance(account.id, parsed.amountMinor, draftNote.trim(), adjustOp.current.id);
      adjustOp.current = { id: newId(), key: '' };
      setAdjustOpen(false);
      showToast('Balance adjusted');
    } catch (cause) {
      setFormError(errorMessage(cause));
    } finally {
      setBusy(false);
    }
  };

  const confirmRemove = async () => {
    setRemoveOpen(false);
    setBusy(true);
    try {
      const outcome = await removeAccount(account.id, newId());
      showToast(outcome === 'archived' ? `${account.name} removed. Its history is kept.` : `${account.name} deleted`);
      goBack();
    } catch (cause) {
      showToast(errorMessage(cause), 'error');
    } finally {
      setBusy(false);
    }
  };

  const parsedDraft = adjustOpen ? parseSignedAmount(draftBalance, account.currency) : null;

  return (
    <div className="page">
      <PageHeader title={account.name} onBack={goBack} />
      <section className="card account-hero">
        <span className={`account-row__icon account-row__icon--${account.kind}`}>
          <AccountIcon kind={account.kind} size={22} />
        </span>
        <p className="account-hero__meta">
          {ACCOUNT_KIND_LABEL[account.kind]} · {account.currency}
          {account.isDefaultCash && ' · Default account'}
          {archived && ' · Removed'}
        </p>
        <AnimatedNumber className={`account-hero__balance${account.balanceMinor < 0 ? ' amount--expense' : ''}`} value={formatMoney(account.balanceMinor, account.currency)} data-testid="account-balance" />
        {!archived && (
          <div className="action-row">
            <button
              type="button"
              className="button button--ghost button--small"
              onClick={() => {
                setDraftName(account.name);
                setDraftCurrency(account.currency);
                setFormError(null);
                setEditOpen(true);
              }}
              data-testid="edit-account"
            >
              <Pencil size={16} aria-hidden="true" /> Edit
            </button>
            <button
              type="button"
              className="button button--ghost button--small"
              onClick={() => {
                setDraftBalance(toDecimalString(account.balanceMinor, account.currency));
                setDraftNote('');
                setFormError(null);
                setAdjustOpen(true);
              }}
              data-testid="adjust-balance"
            >
              <Scale size={16} aria-hidden="true" /> Adjust balance
            </button>
          </div>
        )}
      </section>

      <section className="card" aria-labelledby="activity-heading">
        <h2 id="activity-heading" className="card__title">
          Recent activity
        </h2>
        {error && <p className="inline-alert">{error}</p>}
        {!items && !error && <SkeletonBlock height={56} />}
        {items && items.length === 0 && <p className="card__text">No activity yet.</p>}
        {items && items.length > 0 && (
          <div className="list">
            {items.map((item) => (
              <TransactionRow key={item.id} item={item} onOpen={() => navigate({ name: 'transaction', id: item.id })} />
            ))}
          </div>
        )}
      </section>

      {!archived && (
        <section className="card settings-list">
          <button
            type="button"
            className="settings-row settings-row--danger"
            onClick={() => (removal.allowed ? setRemoveOpen(true) : showToast(removal.reason, 'info'))}
            aria-disabled={!removal.allowed}
            disabled={busy}
            data-testid="remove-account"
          >
            {removal.allowed && removal.outcome === 'archive' ? <Archive size={18} aria-hidden="true" /> : <Trash2 size={18} aria-hidden="true" />}
            <span className="settings-row__label">
              Remove account
              {!removal.allowed && <span className="settings-row__hint">{removal.reason}</span>}
            </span>
          </button>
        </section>
      )}

      <Modal isOpen={editOpen} onClose={() => setEditOpen(false)} title="Edit account" placement="top">
        <form
          className="form"
          onSubmit={(event) => {
            event.preventDefault();
            void saveEdit();
          }}
        >
          <div className="field">
            <label htmlFor={nameId} className="field__label">
              Name
            </label>
            <input id={nameId} className="field__input" maxLength={60} value={draftName} onChange={(e) => setDraftName(e.target.value)} data-autofocus data-testid="edit-account-name" />
          </div>
          <div className="field">
            <label htmlFor={currencyId} className="field__label">
              Currency
            </label>
            <CurrencySelect id={currencyId} value={draftCurrency} onChange={setDraftCurrency} disabled={!canChangeCurrency(account)} />
            <span className="field__hint">
              {canChangeCurrency(account)
                ? 'You can change the currency until the account has its first transaction.'
                : 'This account already has transactions recorded in its currency, so the currency is locked. To use another currency, add a new account and transfer the money.'}
            </span>
          </div>
          {formError && (
            <p className="inline-alert" role="alert">
              {formError}
            </p>
          )}
          <div className="modal__actions">
            <button type="button" className="button button--ghost" onClick={() => setEditOpen(false)}>
              Cancel
            </button>
            <button type="submit" className="button button--primary" disabled={busy} data-testid="save-account">
              {busy ? 'Saving…' : 'Save'}
            </button>
          </div>
        </form>
      </Modal>

      <Modal isOpen={adjustOpen} onClose={() => setAdjustOpen(false)} title="Adjust balance" description="Enter what the account actually holds. FinTrack records the difference as a balance adjustment, so your history stays complete." placement="top">
        <form
          className="form"
          onSubmit={(event) => {
            event.preventDefault();
            void saveAdjustment();
          }}
        >
          <div className="field">
            <label htmlFor={balanceId} className="field__label">
              Actual balance ({account.currency})
            </label>
            <input id={balanceId} className="field__input" inputMode="decimal" value={draftBalance} onChange={(e) => setDraftBalance(e.target.value)} data-autofocus data-testid="adjust-input" />
            {parsedDraft?.ok && parsedDraft.amountMinor !== account.balanceMinor && (
              <span className="field__hint">
                Adjustment: {parsedDraft.amountMinor > account.balanceMinor ? '+' : '−'}
                {formatMoney(Math.abs(subtractMinor(parsedDraft.amountMinor, account.balanceMinor)), account.currency)}
              </span>
            )}
          </div>
          <div className="field">
            <label htmlFor={noteId} className="field__label">
              Note (optional)
            </label>
            <input id={noteId} className="field__input" maxLength={200} placeholder="e.g. Matched bank statement" value={draftNote} onChange={(e) => setDraftNote(e.target.value)} />
          </div>
          {formError && (
            <p className="inline-alert" role="alert">
              {formError}
            </p>
          )}
          <div className="modal__actions">
            <button type="button" className="button button--ghost" onClick={() => setAdjustOpen(false)}>
              Cancel
            </button>
            <button type="submit" className="button button--primary" disabled={busy} data-testid="save-adjustment">
              {busy ? 'Saving…' : 'Record adjustment'}
            </button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        isOpen={removeOpen}
        title={`Remove ${account.name}?`}
        description={
          removal.allowed && removal.outcome === 'archive'
            ? 'It disappears from your accounts and forms. Its past transactions stay in your history and reports.'
            : 'This account has no activity, so it will be deleted.'
        }
        confirmLabel="Remove"
        destructive
        onCancel={() => setRemoveOpen(false)}
        onConfirm={() => void confirmRemove()}
      />
    </div>
  );
}
