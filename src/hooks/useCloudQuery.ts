import { useEffect, useRef, useState } from 'react';
import { errorMessage } from '../services/cloud/cloudErrors';
import { useFinance } from '../store/financeStore';
import { cachedQuery } from '../store/history';

/**
 * Runs a read against the cloud services and re-runs it when `key` changes or after any ledger
 * change (store revision). Stale answers from an earlier key are ignored. Offline, the last answer
 * this device saw for the same key is shown instead (`fromCache`).
 */
export function useCloudQuery<T>(key: string | null, load: () => Promise<T>): { data: T | null; error: string | null; loading: boolean; fromCache: boolean } {
  const revision = useFinance((s) => s.revision);
  const userId = useFinance((s) => s.userId);
  const [result, setResult] = useState<{ key: string; data: T | null; error: string | null; fromCache: boolean } | null>(null);
  const loadRef = useRef(load);
  loadRef.current = load;
  useEffect(() => {
    if (key === null || !userId) return undefined;
    let live = true;
    cachedQuery(key, () => loadRef.current())
      .then(({ data, fromCache }) => live && setResult({ key, data, error: null, fromCache }))
      .catch((cause: unknown) => live && setResult((previous) => (previous && previous.key === key && previous.data !== null ? previous : { key, data: null, error: errorMessage(cause), fromCache: false })));
    return () => {
      live = false;
    };
  }, [key, revision, userId]);
  const current = result && result.key === key ? result : null;
  return { data: current?.data ?? null, error: current?.error ?? null, loading: key !== null && current === null, fromCache: current?.fromCache ?? false };
}
