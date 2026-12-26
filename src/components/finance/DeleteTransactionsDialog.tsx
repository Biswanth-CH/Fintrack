import { useEffect, useState } from 'react';
import { newId } from '../../lib/ids';
import { errorMessage } from '../../services/cloud/cloudErrors';
import { deleteTransaction, deleteTransactions } from '../../store/financeStore';
import { showToast } from '../../store/toastStore';
import { isBalanceRecord } from '../../domain/transactionQuery';
import type { TransactionListItem } from '../../types/finance';
import { refuse } from '../../utils/shake';
import { ConfirmDialog } from '../ConfirmDialog';
import { Modal } from '../Modal';
import { HoldButton } from '../ui/HoldButton';

/** What deleting these does to the balances. Adjustments and opening balances only leave the lists. */
export function deletionEffect(items: readonly TransactionListItem[]): string {
  const records = items.filter(isBalanceRecord).length;
  if (items.length > 0 && records === items.length) return 'Your balances stay the same.';
  return records > 0 ? 'Balances and totals will change. Adjustments and opening balances don’t affect them.' : 'Balances and totals will change.';
}

export function nameOf(items: readonly TransactionListItem[]): string {
  const kind = items[0]?.kind;
  if (!items.every((item) => item.kind === kind)) return 'transaction';
  return kind === 'adjustment' ? 'adjustment' : kind === 'opening_balance' ? 'opening balance' : 'transaction';
}

const sentence = (words: string) => words.charAt(0).toUpperCase() + words.slice(1);
/** "Opening balance deleted" */
export const deletedMessage = (item: TransactionListItem): string => `${sentence(nameOf([item]))} deleted`;

/** One transaction. */
export function DeleteTransactionDialog({ item, onClose }: { item: TransactionListItem | null; onClose: () => void }) {
  // Keeps its words while the dialog closes.
  const [last, setLast] = useState(item);
  if (item && item !== last) setLast(item);
  const shown = last ? [last] : [];
  return (
    <ConfirmDialog
      isOpen={item !== null}
      title={`Delete this ${nameOf(shown)}?`}
      description={deletionEffect(shown)}
      confirmLabel="Delete"
      destructive
      onCancel={onClose}
      onConfirm={() => {
        onClose();
        if (item) deleteTransaction(item, newId()).then(() => showToast(deletedMessage(item)), (cause: unknown) => showToast(errorMessage(cause), 'error'));
      }}
    />
  );
}

/** Several, all or none. */
export function DeleteTransactionsDialog({ items, isOpen, onClose, onDeleted }: { items: readonly TransactionListItem[]; isOpen: boolean; onClose: () => void; onDeleted: () => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Deleting empties the selection before the dialog has closed.
  const [last, setLast] = useState(items);
  if (isOpen && !busy && items !== last) setLast(items);
  useEffect(() => {
    if (isOpen) setError(null);
  }, [isOpen]);
  const what = `${last.length} ${nameOf(last)}${last.length === 1 ? '' : 's'}`;

  const confirm = async () => {
    setBusy(true);
    setError(null);
    try {
      await deleteTransactions(last, newId());
      showToast(`${what} deleted`);
      onDeleted();
    } catch (cause) {
      setError(refuse(errorMessage(cause)));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal isOpen={isOpen} onClose={() => !busy && onClose()} title={`Delete ${what}?`} description={deletionEffect(last)}>
      {error && (
        <p className="inline-alert" role="alert">
          {error}
        </p>
      )}
      <div className="modal__actions">
        <button type="button" className="button button--ghost" onClick={onClose} disabled={busy} data-autofocus>
          Cancel
        </button>
        <HoldButton label="Hold to delete" busyLabel="Deleting…" busy={busy} onConfirm={() => void confirm()} testId="confirm-delete-many" />
      </div>
    </Modal>
  );
}
