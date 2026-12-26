/**
 * The offline sync queue's rules (Phase 8), kept free of storage and network so they can be
 * unit-tested. The engine (store/syncEngine.ts) persists the queue in IndexedDB and runs it.
 *
 * Rules:
 *  - Operations run strictly in the order they were made, one at a time.
 *  - A temporary failure (no connection, server unreachable) stops the run: later operations wait,
 *    so an expense never reaches the server before the account it was saved to.
 *  - A permanent failure (refused by the server: validation, conflict, missing item, no access)
 *    marks that operation failed and the run continues. Failed operations stay in the queue until
 *    the person retries or discards them (they are never lost silently).
 *  - Every operation carries its own idempotency key (= operation id) which the server records,
 *    so an operation that reached the server before the connection dropped is not applied twice.
 */

export type QueueStatus = 'pending' | 'failed';
export type FailureKind = 'network' | 'auth' | 'conflict' | 'validation' | 'permission' | 'unknown';

export interface QueuedOperation<P = unknown> {
  /** Unique id of this change; also its idempotency key on the server. */
  operationId: string;
  userId: string;
  entityType: string;
  entityId: string;
  /** Registered operation name, e.g. "transaction.save". */
  opType: string;
  payload: P;
  createdAt: string;
  retryCount: number;
  status: QueueStatus;
  /** Same as operationId: sent to the server so a replay is a no-op. */
  idempotencyKey: string;
  lastError: string | null;
  failureKind: FailureKind | null;
  /** Earliest time (ms) the next attempt may run after a temporary failure. */
  nextAttemptAt: number;
  /**
   * True when an earlier queued change to the same item existed when this one was made: if the
   * server reports a version conflict it may be our own earlier change, so the engine re-reads the
   * latest version once and retries.
   */
  rebase: boolean;
}

export type RunResult = { ok: true } | { ok: false; kind: FailureKind; message: string };

export interface NewOperation<P> {
  operationId: string;
  userId: string;
  entityType: string;
  entityId: string;
  opType: string;
  payload: P;
}

/** One change can be about several items: their ids, with a space between them. */
const shareItem = (a: string, b: string): boolean => a === b || a.split(' ').some((id) => b.split(' ').includes(id));

export function createOperation<P>(input: NewOperation<P>, queue: readonly QueuedOperation[], now: Date = new Date()): QueuedOperation<P> {
  return {
    ...input,
    createdAt: now.toISOString(),
    retryCount: 0,
    status: 'pending',
    idempotencyKey: input.operationId,
    lastError: null,
    failureKind: null,
    nextAttemptAt: 0,
    rebase: queue.some((op) => op.entityType === input.entityType && shareItem(op.entityId, input.entityId) && op.status === 'pending'),
  };
}

/** Temporary failures retry after 2 s, 4 s, 8 s … up to 5 minutes. */
export function backoffMs(retryCount: number): number {
  return Math.min(300_000, 2000 * 2 ** Math.max(0, retryCount - 1));
}

/** Unknown server errors are retried a few times, then reported so they can't block forever. */
export const MAX_UNKNOWN_RETRIES = 5;

export function isTemporary(kind: FailureKind, retryCount: number): boolean {
  if (kind === 'network' || kind === 'auth') return true;
  return kind === 'unknown' && retryCount < MAX_UNKNOWN_RETRIES;
}

export interface DrainResult {
  queue: QueuedOperation[];
  synced: QueuedOperation[];
  failed: QueuedOperation[];
  /** Why the run stopped early (later operations still pending), or null if it reached the end. */
  stoppedBy: 'network' | 'auth' | 'unknown' | 'waiting' | null;
}

/**
 * Runs pending operations in order. `save` is called after every step so a reload in the middle
 * never loses or repeats work beyond what the idempotency keys already cover.
 */
export async function drainQueue(
  start: readonly QueuedOperation[],
  run: (op: QueuedOperation) => Promise<RunResult>,
  save: (queue: QueuedOperation[]) => Promise<void>,
  now: () => number = Date.now,
): Promise<DrainResult> {
  let queue = [...start];
  const synced: QueuedOperation[] = [];
  const failed: QueuedOperation[] = [];
  for (const op of start) {
    if (op.status !== 'pending') continue;
    if (op.nextAttemptAt > now()) return { queue, synced, failed, stoppedBy: 'waiting' };
    const result = await run(op);
    if (result.ok) {
      queue = queue.filter((item) => item.operationId !== op.operationId);
      synced.push(op);
      await save(queue);
      continue;
    }
    const retryCount = op.retryCount + 1;
    if (isTemporary(result.kind, op.retryCount)) {
      const waiting: QueuedOperation = { ...op, retryCount, lastError: result.message, failureKind: result.kind, nextAttemptAt: now() + backoffMs(retryCount) };
      queue = queue.map((item) => (item.operationId === op.operationId ? waiting : item));
      await save(queue);
      return { queue, synced, failed, stoppedBy: result.kind === 'auth' ? 'auth' : result.kind === 'network' ? 'network' : 'unknown' };
    }
    const dead: QueuedOperation = { ...op, retryCount, status: 'failed', lastError: result.message, failureKind: result.kind };
    queue = queue.map((item) => (item.operationId === op.operationId ? dead : item));
    failed.push(dead);
    await save(queue);
  }
  return { queue, synced, failed, stoppedBy: null };
}

/** Puts a failed operation back in line (it keeps its place and its idempotency key). */
export function retryOperation(queue: readonly QueuedOperation[], operationId: string): QueuedOperation[] {
  return queue.map((op) => (op.operationId === operationId ? { ...op, status: 'pending', nextAttemptAt: 0, rebase: op.rebase || op.failureKind === 'conflict' } : op));
}

/** Makes every waiting operation eligible now (Sync now / back online). */
export function wakeQueue(queue: readonly QueuedOperation[]): QueuedOperation[] {
  return queue.map((op) => (op.status === 'pending' && op.nextAttemptAt > 0 ? { ...op, nextAttemptAt: 0 } : op));
}
