import { hiddenRecords } from '../domain/transactionQuery';
import { useUiPreferences } from '../store/uiPreferencesStore';
import { useEffect, useState } from 'react';
import { errorMessage } from '../services/cloud/cloudErrors';
import { recentForAccounts } from '../services/cloud/transactionService';
import { useFinance } from '../store/financeStore';
import { lastSeen } from '../store/freshness';
import type { TransactionListItem } from '../types/finance';

/** Latest activity of one account, re-read after every ledger change. */
export function useRecentForAccount(accountId: string, limit = 20) {
  const hideAdjustments = useUiPreferences((p) => p.hideAdjustments);
  const hideOpeningBalances = useUiPreferences((p) => p.hideOpeningBalances);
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
  const without = hiddenRecords({ hideAdjustments, hideOpeningBalances }).without;
  return { items: items && without ? items.filter((item) => !without.some((kind) => kind === item.kind)) : items, error };
}
