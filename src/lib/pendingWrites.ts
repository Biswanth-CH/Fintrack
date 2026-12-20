/**
 * Counts Supabase WRITE requests that are still in flight (reused from GymTrack). FinTrack's
 * offline queue (Phase 8) adds its own pending count; this one covers live requests. Before an app
 * update reloads the page we wait until this count is zero, so no save is cut off half-way.
 */

const listeners = new Set<() => void>();
let inFlight = 0;

const notify = () => listeners.forEach((listener) => listener());

export function pendingWriteCount(): number {
  return inFlight;
}

export function subscribePendingWrites(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** True for requests that change data (REST / RPC writes, Storage uploads and deletes). */
export function isWriteRequest(method: string | undefined): boolean {
  const verb = (method ?? 'GET').toUpperCase();
  return verb !== 'GET' && verb !== 'HEAD' && verb !== 'OPTIONS';
}

/** `fetch` for the Supabase client that tracks writes. Reads pass straight through. */
export const trackedFetch: typeof fetch = async (input, init) => {
  const method = init?.method ?? (input instanceof Request ? input.method : 'GET');
  if (!isWriteRequest(method)) return fetch(input, init);
  inFlight += 1;
  notify();
  try {
    return await fetch(input, init);
  } finally {
    inFlight -= 1;
    notify();
  }
};

/** Resolves once no write is in flight (immediately when none is). */
export function waitForPendingWrites(timeoutMs = 15_000): Promise<boolean> {
  if (inFlight === 0) return Promise.resolve(true);
  return new Promise((resolve) => {
    const timer = window.setTimeout(() => {
      unsubscribe();
      resolve(inFlight === 0);
    }, timeoutMs);
    const unsubscribe = subscribePendingWrites(() => {
      if (inFlight !== 0) return;
      window.clearTimeout(timer);
      unsubscribe();
      resolve(true);
    });
  });
}
