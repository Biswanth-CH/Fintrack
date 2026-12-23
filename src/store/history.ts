import { queryLocal } from '../domain/localQuery';
import type { TransactionFilters } from '../domain/transactionQuery';
import { CloudError, toCloudError } from '../services/cloud/cloudErrors';
import { getTransaction, listTransactions } from '../services/cloud/transactionService';
import { cachedTransaction, cachedTransactions, cacheTransactions, kvGet, kvSet } from '../services/local/localDb';
import type { TransactionListItem } from '../types/finance';
import { getFinanceState } from './financeStore';
import { AnswerCache, lastSeen, REPORT_FRESH_MS } from './freshness';

const answers = new AnswerCache(REPORT_FRESH_MS);

/** The browser knows it has no connection: skip the request (and its retries) and use the device copy. */
const offlineError = () => new CloudError('You’re offline.', 'network');
const knownOffline = () => typeof navigator !== 'undefined' && navigator.onLine === false;

/**
 * History reads that keep working offline (Phase 8). Online they ask the server (one page at a
 * time; the full history is never downloaded) and remember the rows in IndexedDB. Offline they
 * answer from those remembered rows, with the same filters and sort.
 */

export interface HistoryPage {
  items: TransactionListItem[];
  hasMore: boolean;
  /** True when the server couldn't be reached and the rows come from this device. */
  fromCache: boolean;
}

export async function loadHistoryPage(filters: TransactionFilters, page: number): Promise<HistoryPage> {
  const userId = getFinanceState().userId;
  try {
    if (knownOffline()) throw offlineError();
    const result = await listTransactions(filters, page);
    if (userId) void cacheTransactions(userId, result.items);
    return { ...result, fromCache: false };
  } catch (error) {
    if (!userId || toCloudError(error).kind !== 'network') throw error;
    return { ...queryLocal(await cachedTransactions(userId), filters, page), fromCache: true };
  }
}

/** One row by id: server first, then this device's copy. */
export async function loadHistoryItem(id: string): Promise<{ item: TransactionListItem | null; fromCache: boolean }> {
  const userId = getFinanceState().userId;
  try {
    if (knownOffline()) throw offlineError();
    const item = await getTransaction(id);
    if (userId && item) void cacheTransactions(userId, [item]);
    return { item, fromCache: false };
  } catch (error) {
    if (!userId || toCloudError(error).kind !== 'network') throw error;
    return { item: await cachedTransaction(userId, id), fromCache: true };
  }
}

/**
 * Generic offline fallback for read-only server queries (analytics, card activity, goal history):
 * the last successful answer for the same key is kept on this device and returned when offline.
 */
const queryKey = (key: string) => `query:${getFinanceState().userId ?? 'anonymous'}:${key}`;

/** The answer this visit already saw for a key, without waiting. */
export function peekQuery<T>(key: string): T | undefined {
  return lastSeen.get<T>(queryKey(key));
}

export async function cachedQuery<T>(key: string, load: () => Promise<T>): Promise<{ data: T; fromCache: boolean; savedAt: string | null }> {
  const storageKey = queryKey(key);
  try {
    if (knownOffline()) throw offlineError();
    const { revision, loadedAt } = getFinanceState();
    const data = await answers.get(`${revision}|${loadedAt ?? ''}`, storageKey, load);
    lastSeen.set(storageKey, data);
    void kvSet(storageKey, { savedAt: new Date().toISOString(), data });
    return { data, fromCache: false, savedAt: null };
  } catch (error) {
    if (toCloudError(error).kind !== 'network') throw error;
    const saved = await kvGet<{ savedAt: string; data: T }>(storageKey);
    if (!saved) throw error;
    return { data: saved.data, fromCache: true, savedAt: saved.savedAt };
  }
}
