import { useEffect, useState } from 'react';
import { errorMessage } from '../services/cloud/cloudErrors';
import { useFinance } from '../store/financeStore';
import { loadHistoryItem } from '../store/history';
import type { TransactionListItem } from '../types/finance';

/**
 * One history row by id; reloaded after any ledger change. `null` item = not found / deleted.
 * A change made on this device and not synced yet wins over the server's / cached copy.
 */
export function useTransaction(id: string) {
  const revision = useFinance((s) => s.revision);
  const userId = useFinance((s) => s.userId);
  const pendingRow = useFinance((s) => s.pendingRows.find((r) => r.id === id) ?? null);
  const pendingDeleted = useFinance((s) => s.pendingDeletedIds.includes(id));
  const cached = useFinance((s) => s.recent.find((r) => r.id === id) ?? null);
  const [state, setState] = useState<{ loading: boolean; item: TransactionListItem | null; error: string | null }>({ loading: true, item: cached, error: null });
  useEffect(() => {
    if (!userId) return undefined;
    let live = true;
    loadHistoryItem(id)
      .then(({ item }) => live && setState({ loading: false, item, error: null }))
      .catch((cause: unknown) => live && setState((s) => ({ ...s, loading: false, error: errorMessage(cause) })));
    return () => {
      live = false;
    };
  }, [id, revision, userId]);
  if (pendingDeleted) return { loading: false, item: null, error: null };
  if (pendingRow) return { loading: false, item: pendingRow, error: null };
  return state;
}
