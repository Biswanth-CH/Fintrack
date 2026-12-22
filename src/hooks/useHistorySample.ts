import { useEffect, useMemo, useState } from 'react';
import { recentTransactions } from '../services/cloud/transactionService';
import { cachedTransactions, cacheTransactions } from '../services/local/localDb';
import { useFinance } from '../store/financeStore';
import type { TransactionListItem } from '../types/finance';

const NONE: TransactionListItem[] = [];
/** Enough history for useful suggestions, asked for once per visit and person, then kept on the device. */
const SAMPLE_SIZE = 200;
let sampledFor: string | null = null;

/**
 * Recent transactions, newest first, to rank categories and suggest descriptions: from this device,
 * topped up from the server the first time (a new device has seen almost nothing yet).
 */
export function useHistorySample(): readonly TransactionListItem[] {
  const userId = useFinance((s) => s.userId);
  const recent = useFinance((s) => s.recent);
  const [saved, setSaved] = useState<TransactionListItem[]>(NONE);
  useEffect(() => {
    if (!userId) return undefined;
    let live = true;
    void cachedTransactions(userId).then((rows) => live && setSaved(rows));
    return () => {
      live = false;
    };
  }, [userId, recent]);
  useEffect(() => {
    if (!userId || sampledFor === userId) return;
    sampledFor = userId;
    recentTransactions(SAMPLE_SIZE).then(
      (rows) => {
        setSaved((current) => [...current, ...rows]);
        void cacheTransactions(userId, rows);
      },
      () => {
        sampledFor = null; // offline: suggestions use what the device has
      },
    );
  }, [userId]);
  return useMemo(() => [...new Map([...saved, ...recent].map((row) => [row.id, row])).values()].sort((a, b) => b.occurredOn.localeCompare(a.occurredOn)), [saved, recent]);
}
