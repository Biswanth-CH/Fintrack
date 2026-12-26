import { useSyncExternalStore } from 'react';
import { kvDelete, kvGet, kvSet } from '../services/local/localDb';
import { createOperation, drainQueue, retryOperation, wakeQueue, type NewOperation, type QueuedOperation, type RunResult } from '../sync/syncQueue';

/**
 * Runs the persistent sync queue (Phase 8). The finance store registers how to run each
 * operation; this module stores the queue in IndexedDB, decides when to sync (reconnect, app back
 * in view, a timer while changes wait, Sync now) and publishes the status the banners show.
 */

export interface SyncStatus {
  online: boolean;
  syncing: boolean;
  pending: number;
  failed: QueuedOperation[];
  /** Set when syncing stopped because the session expired. */
  needsSignIn: boolean;
  lastSyncedAt: string | null;
  lastError: string | null;
}

interface Hooks {
  run: (op: QueuedOperation) => Promise<RunResult>;
  /** After operations reached the server (the store reloads the server's numbers). */
  onSynced: (ops: QueuedOperation[]) => void;
  /** After operations were refused for good (the store drops their optimistic effect). */
  onFailed: (ops: QueuedOperation[]) => void;
}

let hooks: Hooks | null = null;
let userId: string | null = null;
let queue: QueuedOperation[] = [];
let running: Promise<void> | null = null;
let again = false;
let timer: number | null = null;
const listeners = new Set<() => void>();
let status: SyncStatus = {
  online: typeof navigator === 'undefined' ? true : navigator.onLine,
  syncing: false,
  pending: 0,
  failed: [],
  needsSignIn: false,
  lastSyncedAt: null,
  lastError: null,
};

const queueKey = (id: string) => `queue:${id}`;

function publish(patch: Partial<SyncStatus> = {}): void {
  status = {
    ...status,
    ...patch,
    pending: queue.filter((op) => op.status === 'pending').length,
    failed: queue.filter((op) => op.status === 'failed'),
  };
  listeners.forEach((listener) => listener());
}

async function save(next: QueuedOperation[]): Promise<void> {
  queue = next;
  if (userId) await kvSet(queueKey(userId), next);
  publish();
}

export function configureSync(next: Hooks): void {
  hooks = next;
}

export function useSyncStatus(): SyncStatus {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => status,
    () => status,
  );
}

export function getSyncStatus(): SyncStatus {
  return status;
}

/** Operations still to apply on top of the server's data (pending ones, in order). */
export function pendingOperations(): readonly QueuedOperation[] {
  return queue.filter((op) => op.status === 'pending');
}

/** Loads the signed-in person's queue (it survives reloads and browser restarts). */
export async function loadQueue(id: string): Promise<void> {
  userId = id;
  const stored = await kvGet<QueuedOperation[]>(queueKey(id));
  queue = Array.isArray(stored) ? stored.filter((op) => op.userId === id) : [];
  publish({ needsSignIn: false, lastError: null });
}

export function unloadQueue(): void {
  userId = null;
  queue = [];
  publish({ syncing: false, needsSignIn: false, lastError: null });
}

export async function enqueue<P>(input: NewOperation<P>): Promise<QueuedOperation<P>> {
  const op = createOperation(input, queue);
  await save([...queue, op]);
  return op;
}

/** Removes an operation for good (Discard, or a change the person saw refused right away). */
export async function removeOperation(operationId: string): Promise<void> {
  await save(queue.filter((op) => op.operationId !== operationId));
}

/** Drops waiting and failed changes for good, so nothing that was cleared comes back. */
export async function dropOperations(which: (op: QueuedOperation) => boolean): Promise<void> {
  await save(queue.filter((op) => !which(op)));
}

/** The whole queue of someone whose account is gone. */
export async function deleteQueue(id: string): Promise<void> {
  await kvDelete(queueKey(id));
}

export function hasOperation(operationId: string): boolean {
  return queue.some((op) => op.operationId === operationId);
}

export function operationStatus(operationId: string): QueuedOperation | null {
  return queue.find((op) => op.operationId === operationId) ?? null;
}

function scheduleNext(): void {
  if (typeof window === 'undefined') return;
  if (timer !== null) window.clearTimeout(timer);
  timer = null;
  const waiting = queue.filter((op) => op.status === 'pending');
  if (waiting.length === 0 || !status.online) return;
  const next = Math.min(...waiting.map((op) => op.nextAttemptAt));
  timer = window.setTimeout(() => void syncNow({ wake: false }), Math.max(1000, next - Date.now()));
}

async function runOnce(): Promise<void> {
  if (!hooks || !userId) return;
  const current = hooks;
  publish({ syncing: true });
  const result = await drainQueue(queue, (op) => current.run(op), save);
  const stillWaiting = result.queue.find((op) => op.status === 'pending' && op.lastError);
  publish({
    syncing: false,
    needsSignIn: result.stoppedBy === 'auth',
    lastSyncedAt: result.synced.length > 0 ? new Date().toISOString() : status.lastSyncedAt,
    lastError: result.stoppedBy ? (stillWaiting?.lastError ?? null) : null,
  });
  if (result.synced.length > 0) current.onSynced(result.synced);
  if (result.failed.length > 0) current.onFailed(result.failed);
  scheduleNext();
}

/**
 * Sends waiting changes now. Calls made while a run is going join it (one more pass runs after).
 * `wake` makes operations that are backing off after a failure eligible immediately.
 */
export async function syncNow({ wake = true } = {}): Promise<void> {
  if (wake) queue = wakeQueue(queue);
  if (running) {
    again = true;
    return running;
  }
  running = (async () => {
    do {
      again = false;
      await runOnce();
    } while (again);
  })().finally(() => {
    running = null;
  });
  return running;
}

export async function retryFailed(operationId: string): Promise<void> {
  await save(retryOperation(queue, operationId));
  await syncNow();
}

if (typeof window !== 'undefined') {
  window.addEventListener('online', () => {
    publish({ online: true });
    void syncNow();
  });
  window.addEventListener('offline', () => publish({ online: false }));
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && status.pending > 0) void syncNow();
  });
}
