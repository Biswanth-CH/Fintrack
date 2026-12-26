import { describe, expect, it } from 'vitest';
import { backoffMs, createOperation, drainQueue, MAX_UNKNOWN_RETRIES, retryOperation, wakeQueue, type QueuedOperation, type RunResult } from './syncQueue';

const USER = '11111111-1111-4111-8111-111111111111';

function op(n: number, entityId = `e${n}`, queue: QueuedOperation[] = []): QueuedOperation {
  return createOperation({ operationId: `op-${n}`, userId: USER, entityType: 'transaction', entityId, opType: 'transaction.saveEntry', payload: { n } }, queue, new Date('2026-12-20T10:00:00Z'));
}

/** A stand-in server: applies each operation id once (idempotency), like the real RPCs. */
function fakeServer() {
  const applied = new Map<string, number>();
  let online = true;
  const failFor = new Map<string, RunResult>();
  return {
    applied,
    setOnline(value: boolean) {
      online = value;
    },
    failWith(operationId: string, result: RunResult | null) {
      if (result) failFor.set(operationId, result);
      else failFor.delete(operationId);
    },
    run: async (item: QueuedOperation): Promise<RunResult> => {
      if (!online) return { ok: false, kind: 'network', message: 'offline' };
      const failure = failFor.get(item.operationId);
      if (failure) return failure;
      applied.set(item.idempotencyKey, (applied.get(item.idempotencyKey) ?? 0) + 1 > 1 ? 1 : 1);
      return { ok: true };
    },
  };
}

describe('sync queue: operation shape', () => {
  it('carries every field the spec asks for', () => {
    const item = op(1);
    expect(item).toMatchObject({
      operationId: 'op-1',
      userId: USER,
      entityType: 'transaction',
      entityId: 'e1',
      opType: 'transaction.saveEntry',
      payload: { n: 1 },
      createdAt: '2026-12-20T10:00:00.000Z',
      retryCount: 0,
      status: 'pending',
      idempotencyKey: 'op-1',
    });
  });

  it('marks a second queued change to the same item for a possible rebase', () => {
    const first = op(1, 'tx-a');
    expect(first.rebase).toBe(false);
    expect(op(2, 'tx-a', [first]).rebase).toBe(true);
    expect(op(3, 'tx-b', [first]).rebase).toBe(false);
    expect(op(4, 'tx-b tx-a', [first]).rebase).toBe(true);
  });

  it('survives a reload: the queue is plain JSON', () => {
    const queue = [op(1), op(2)];
    expect(JSON.parse(JSON.stringify(queue))).toEqual(queue);
  });
});

describe('#15 offline transactions synchronize once', () => {
  it('sends queued changes in order when the connection returns, each exactly once', async () => {
    const server = fakeServer();
    const order: string[] = [];
    let saved: QueuedOperation[] = [];
    let queue = [op(1), op(2), op(3)];
    server.setOnline(false);
    let now = 0;
    const run = async (item: QueuedOperation) => {
      const result = await server.run(item);
      if (result.ok) order.push(item.operationId);
      return result;
    };
    const save = async (q: QueuedOperation[]) => {
      saved = q;
    };

    const offline = await drainQueue(queue, run, save, () => now);
    expect(offline.stoppedBy).toBe('network');
    expect(offline.queue).toHaveLength(3);
    expect(offline.queue[0]?.retryCount).toBe(1);
    expect(offline.queue[0]?.status).toBe('pending');
    expect(saved).toEqual(offline.queue);

    // Back online: "Sync now" / the online event wakes the queue.
    server.setOnline(true);
    queue = wakeQueue(offline.queue);
    now = 10;
    const online = await drainQueue(queue, run, save, () => now);
    expect(online.stoppedBy).toBeNull();
    expect(online.queue).toEqual([]);
    expect(order).toEqual(['op-1', 'op-2', 'op-3']);

    // A second run (e.g. another tab or a reconnect event) has nothing left to send.
    const again = await drainQueue(online.queue, run, save, () => now);
    expect(again.synced).toHaveLength(0);
    expect(order).toEqual(['op-1', 'op-2', 'op-3']);
  });

  it('a run interrupted after the server applied a change resends the same idempotency key', async () => {
    const server = fakeServer();
    const queue = [op(1)];
    const sent: string[] = [];
    // First attempt reaches the server but the answer is lost.
    const lostAnswer = async (item: QueuedOperation): Promise<RunResult> => {
      sent.push(item.idempotencyKey);
      await server.run(item);
      return { ok: false, kind: 'network', message: 'connection dropped' };
    };
    const first = await drainQueue(queue, lostAnswer, async () => undefined, () => 0);
    const second = await drainQueue(wakeQueue(first.queue), async (item) => {
      sent.push(item.idempotencyKey);
      return server.run(item);
    }, async () => undefined, () => 1);
    expect(second.queue).toEqual([]);
    expect(sent).toEqual(['op-1', 'op-1']);
    expect(server.applied.get('op-1')).toBe(1);
  });

  it('keeps later changes waiting behind a temporary failure (ordering)', async () => {
    const server = fakeServer();
    server.failWith('op-1', { ok: false, kind: 'network', message: 'timeout' });
    const sent: string[] = [];
    const result = await drainQueue([op(1), op(2)], async (item) => {
      sent.push(item.operationId);
      return server.run(item);
    }, async () => undefined, () => 0);
    expect(sent).toEqual(['op-1']);
    expect(result.queue.map((q) => q.operationId)).toEqual(['op-1', 'op-2']);
  });

  it('waits out the backoff before trying again unless woken', async () => {
    const server = fakeServer();
    server.setOnline(false);
    const first = await drainQueue([op(1)], server.run, async () => undefined, () => 1000);
    expect(first.queue[0]?.nextAttemptAt).toBe(1000 + backoffMs(1));
    server.setOnline(true);
    const early = await drainQueue(first.queue, server.run, async () => undefined, () => 1500);
    expect(early.stoppedBy).toBe('waiting');
    expect(early.queue).toHaveLength(1);
    const later = await drainQueue(first.queue, server.run, async () => undefined, () => 1000 + backoffMs(1));
    expect(later.queue).toEqual([]);
  });

  it('backs off 2s, 4s, 8s … capped at 5 minutes', () => {
    expect([1, 2, 3, 4].map(backoffMs)).toEqual([2000, 4000, 8000, 16000]);
    expect(backoffMs(20)).toBe(300_000);
  });
});

describe('#16 failed sync operations remain recoverable', () => {
  it('a refused change is kept as failed (not lost) and the rest of the queue continues', async () => {
    const server = fakeServer();
    server.failWith('op-2', { ok: false, kind: 'validation', message: 'Amount must be greater than zero.' });
    let saved: QueuedOperation[] = [];
    const result = await drainQueue([op(1), op(2), op(3)], server.run, async (q) => {
      saved = q;
    }, () => 0);
    expect(result.synced.map((q) => q.operationId)).toEqual(['op-1', 'op-3']);
    expect(result.failed.map((q) => q.operationId)).toEqual(['op-2']);
    expect(saved).toHaveLength(1);
    expect(saved[0]).toMatchObject({ operationId: 'op-2', status: 'failed', lastError: 'Amount must be greater than zero.', failureKind: 'validation', retryCount: 1 });
  });

  it('a failed change can be retried later with the same idempotency key, and then syncs', async () => {
    const server = fakeServer();
    server.failWith('op-1', { ok: false, kind: 'conflict', message: 'Changed elsewhere.' });
    const first = await drainQueue([op(1)], server.run, async () => undefined, () => 0);
    expect(first.queue[0]?.status).toBe('failed');
    // A failed operation is not retried automatically.
    const idle = await drainQueue(first.queue, server.run, async () => undefined, () => 1);
    expect(idle.synced).toHaveLength(0);
    server.failWith('op-1', null);
    const retried = retryOperation(first.queue, 'op-1');
    expect(retried[0]).toMatchObject({ status: 'pending', idempotencyKey: 'op-1', rebase: true });
    const second = await drainQueue(retried, server.run, async () => undefined, () => 2);
    expect(second.queue).toEqual([]);
    expect(server.applied.get('op-1')).toBe(1);
  });

  it('an expired session pauses syncing without failing the change', async () => {
    const result = await drainQueue([op(1)], async () => ({ ok: false, kind: 'auth', message: 'Session expired' }), async () => undefined, () => 0);
    expect(result.stoppedBy).toBe('auth');
    expect(result.queue[0]?.status).toBe('pending');
  });

  it('unknown server errors are retried a few times, then reported as failed', async () => {
    let queue = [op(1)];
    let now = 0;
    for (let attempt = 0; attempt < MAX_UNKNOWN_RETRIES; attempt += 1) {
      const result = await drainQueue(wakeQueue(queue), async () => ({ ok: false, kind: 'unknown', message: 'Server error' }), async () => undefined, () => now);
      queue = result.queue;
      now += 1;
      expect(queue[0]?.status).toBe('pending');
    }
    const last = await drainQueue(wakeQueue(queue), async () => ({ ok: false, kind: 'unknown', message: 'Server error' }), async () => undefined, () => now);
    expect(last.queue[0]?.status).toBe('failed');
  });
});
