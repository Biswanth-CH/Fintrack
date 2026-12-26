import { useEffect, useMemo, useRef, useState } from 'react';
import { mergePending, queryLocal } from '../domain/localQuery';
import type { TransactionFilters } from '../domain/transactionQuery';
import { errorMessage } from '../services/cloud/cloudErrors';
import { getFinanceState, useFinance } from '../store/financeStore';
import { lastSeen } from '../store/freshness';
import { loadHistoryPage } from '../store/history';
import type { TransactionListItem } from '../types/finance';

const listKey = (userId: string | null, filters: TransactionFilters) => `history:${userId ?? ''}:${JSON.stringify(filters)}`;

/** What the list can show before the server answers: the page seen last, else the latest rows the app holds. */
function firstRows(filters: TransactionFilters): TransactionListItem[] {
  const { userId, recent } = getFinanceState();
  return lastSeen.get<TransactionListItem[]>(listKey(userId, filters)) ?? queryLocal(recent, filters, 0).items;
}

/** The transactions that match, a page at a time, with this device's unsynced changes in them. Keep `filters` the same object while nothing changes. */
export function useTransactionPages(filters: TransactionFilters) {
  const revision = useFinance((s) => s.revision);
  const userId = useFinance((s) => s.userId);
  const pendingRows = useFinance((s) => s.pendingRows);
  const pendingDeletedIds = useFinance((s) => s.pendingDeletedIds);
  const [items, setItems] = useState<TransactionListItem[]>(() => firstRows(filters));
  const [page, setPage] = useState(0);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [fromCache, setFromCache] = useState(false);
  const request = useRef(0);

  useEffect(() => {
    if (!userId) return;
    const mine = ++request.current;
    setLoading(true);
    loadHistoryPage(filters, 0)
      .then(({ items: rows, hasMore: more, fromCache: cached }) => {
        setFromCache(cached);
        if (mine !== request.current) return;
        lastSeen.set(listKey(userId, filters), rows);
        setItems(rows);
        setHasMore(more);
        setPage(0);
        setError(null);
      })
      .catch((cause: unknown) => mine === request.current && setError(errorMessage(cause)))
      .finally(() => mine === request.current && setLoading(false));
  }, [filters, revision, userId]);

  const loadMore = () => {
    const mine = ++request.current;
    setLoading(true);
    loadHistoryPage(filters, page + 1)
      .then(({ items: rows, hasMore: more, fromCache: cached }) => {
        setFromCache(cached);
        if (mine !== request.current) return;
        setItems((current) => [...current, ...rows.filter((row) => !current.some((c) => c.id === row.id))]);
        setHasMore(more);
        setPage((p) => p + 1);
      })
      .catch((cause: unknown) => mine === request.current && setError(errorMessage(cause)))
      .finally(() => mine === request.current && setLoading(false));
  };

  // Changes made on this device and not synced yet, placed into the list.
  const shown = useMemo(() => mergePending(items, pendingRows, pendingDeletedIds, filters, true), [items, pendingRows, pendingDeletedIds, filters]);
  return { shown, loading, error, fromCache, hasMore, loadMore };
}
