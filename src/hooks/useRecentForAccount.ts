import { useEffect, useState } from 'react';
import { errorMessage } from '../services/cloud/cloudErrors';
import { recentForAccounts } from '../services/cloud/transactionService';
import { useFinance } from '../store/financeStore';
import { lastSeen } from '../store/freshness';
import type { TransactionListItem } from '../types/finance';

/** Latest activity of one account, re-read after every ledger change. */
export function useRecentForAccount(accountId: string, limit = 20) {
  const revision = useFinance((s) => s.revision);
  const [items, setItems] = useState<TransactionListItem[] | null>(() => lastSeen.get<TransactionListItem[]>(`recent:${accountId}:${limit}`) ?? null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    recentForAccounts([accountId], limit)
      .then((rows) => {
        lastSeen.set(`recent:${accountId}:${limit}`, rows);
        if (live) (setItems(rows), setError(null));
      })
      .catch((cause: unknown) => live && setError(errorMessage(cause)));
    return () => {
      live = false;
    };
  }, [accountId, limit, revision]);
  return { items, error };
}
