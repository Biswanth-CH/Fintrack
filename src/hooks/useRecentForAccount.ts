import { useEffect, useState } from 'react';
import { errorMessage } from '../services/cloud/cloudErrors';
import { recentTransactions } from '../services/cloud/transactionService';
import { useFinance } from '../store/financeStore';
import type { TransactionListItem } from '../types/finance';

/** Latest activity of one account, re-read after every ledger change. */
export function useRecentForAccount(accountId: string, limit = 20) {
  const revision = useFinance((s) => s.revision);
  const [items, setItems] = useState<TransactionListItem[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    recentTransactions(limit, accountId)
      .then((rows) => live && (setItems(rows), setError(null)))
      .catch((cause: unknown) => live && setError(errorMessage(cause)));
    return () => {
      live = false;
    };
  }, [accountId, limit, revision]);
  return { items, error };
}
