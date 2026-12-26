import type { TransactionListItem } from '../../types/finance';

/**
 * FinTrack's on-device database (Phase 8), in IndexedDB:
 *  - `kv`: snapshots of the signed-in person's data, the sync queue, cached query results;
 *    keys are prefixed with the user id so two people on one browser never see each other's data.
 *  - `transactions`: every history row this device has seen, indexed by user and by date, so the
 *    Transactions screen can search and filter offline.
 * Where IndexedDB is unavailable (old private modes, tests) it falls back to memory: the app still
 * works, it just forgets after a reload.
 */

const DB_NAME = 'fintrack';
const DB_VERSION = 1;
const KV = 'kv';
const TX = 'transactions';

interface StoredTransaction {
  key: string;
  userId: string;
  occurredOn: string;
  item: TransactionListItem;
}

const memoryKv = new Map<string, unknown>();
const memoryTx = new Map<string, StoredTransaction>();
let dbPromise: Promise<IDBDatabase | null> | null = null;

function promisify<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('IndexedDB request failed'));
  });
}

function openDb(): Promise<IDBDatabase | null> {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve) => {
    if (typeof indexedDB === 'undefined') return resolve(null);
    try {
      const request = indexedDB.open(DB_NAME, DB_VERSION);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(KV)) db.createObjectStore(KV);
        if (!db.objectStoreNames.contains(TX)) {
          const store = db.createObjectStore(TX, { keyPath: 'key' });
          store.createIndex('user', 'userId');
          store.createIndex('user_date', ['userId', 'occurredOn']);
        }
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => resolve(null);
      request.onblocked = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
  return dbPromise;
}

async function withStore<T>(name: string, mode: IDBTransactionMode, work: (store: IDBObjectStore) => Promise<T>): Promise<T | undefined> {
  const db = await openDb();
  if (!db) return undefined;
  const tx = db.transaction(name, mode);
  const done = new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('IndexedDB transaction failed'));
    tx.onabort = () => reject(tx.error ?? new Error('IndexedDB transaction aborted'));
  });
  const result = await work(tx.objectStore(name));
  await done;
  return result;
}

export async function kvGet<T>(key: string): Promise<T | undefined> {
  try {
    const db = await openDb();
    if (!db) return memoryKv.get(key) as T | undefined;
    return (await withStore(KV, 'readonly', (store) => promisify(store.get(key)))) as T | undefined;
  } catch {
    return memoryKv.get(key) as T | undefined;
  }
}

export async function kvSet(key: string, value: unknown): Promise<void> {
  memoryKv.set(key, value);
  try {
    await withStore(KV, 'readwrite', (store) => promisify(store.put(value, key)));
  } catch {
    // Quota or private mode: the in-memory copy keeps this session working.
  }
}

export async function kvDelete(key: string): Promise<void> {
  memoryKv.delete(key);
  try {
    await withStore(KV, 'readwrite', (store) => promisify(store.delete(key)));
  } catch {
    // Nothing to clean up.
  }
}

const txKey = (userId: string, id: string) => `${userId}:${id}`;

/** Remembers history rows (from any list) for offline search. Newer copies replace older ones. */
export async function cacheTransactions(userId: string, items: readonly TransactionListItem[]): Promise<void> {
  const rows = items.filter((item) => !item.pending).map((item): StoredTransaction => ({ key: txKey(userId, item.id), userId, occurredOn: item.occurredOn, item }));
  if (rows.length === 0) return;
  rows.forEach((row) => memoryTx.set(row.key, row));
  try {
    await withStore(TX, 'readwrite', async (store) => {
      for (const row of rows) store.put(row);
    });
  } catch {
    // Memory copy only.
  }
}

export async function forgetTransactions(userId: string, ids: readonly string[]): Promise<void> {
  ids.forEach((id) => memoryTx.delete(txKey(userId, id)));
  try {
    await withStore(TX, 'readwrite', async (store) => {
      for (const id of ids) store.delete(txKey(userId, id));
    });
  } catch {
    // Memory copy only.
  }
}

/** All cached history rows of one person (read through the `user` index). */
export async function cachedTransactions(userId: string): Promise<TransactionListItem[]> {
  try {
    const rows = await withStore(TX, 'readonly', (store) => promisify(store.index('user').getAll(IDBKeyRange.only(userId)) as IDBRequest<StoredTransaction[]>));
    if (rows) return rows.map((row) => row.item);
  } catch {
    // Fall through to memory.
  }
  return [...memoryTx.values()].filter((row) => row.userId === userId).map((row) => row.item);
}

export async function cachedTransaction(userId: string, id: string): Promise<TransactionListItem | null> {
  try {
    const row = await withStore(TX, 'readonly', (store) => promisify(store.get(txKey(userId, id)) as IDBRequest<StoredTransaction | undefined>));
    if (row) return row.item;
  } catch {
    // Fall through to memory.
  }
  return memoryTx.get(txKey(userId, id))?.item ?? null;
}

/** Removes one person's offline copy (snapshot, cached history and queries) from this device. Changes still waiting to sync stay. */
export async function forgetUserData(userId: string): Promise<void> {
  for (const key of [...memoryKv.keys()]) if (key === `snapshot:${userId}` || key.startsWith(`query:${userId}:`)) memoryKv.delete(key);
  for (const [key, row] of [...memoryTx.entries()]) if (row.userId === userId) memoryTx.delete(key);
  try {
    await withStore(KV, 'readwrite', async (store) => {
      store.delete(`snapshot:${userId}`);
      store.delete(IDBKeyRange.bound(`query:${userId}:`, `query:${userId}:\uffff`));
    });
    await withStore(TX, 'readwrite', async (store) => {
      const keys = await promisify(store.index('user').getAllKeys(IDBKeyRange.only(userId)));
      for (const key of keys) store.delete(key);
    });
  } catch {
    // Nothing more to remove.
  }
}
