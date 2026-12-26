import { useSyncExternalStore } from 'react';
import { monthRange, todayKey, type AccountWithBalance } from '../domain/ledger';
import * as accountsApi from '../services/cloud/accountService';
import * as categoriesApi from '../services/cloud/categoryService';
import { CloudError, NEEDS_UPDATE, toCloudError } from '../services/cloud/cloudErrors';
import { cachedRates, loadRates, type RateSnapshot } from '../services/cloud/exchangeRateService';
import type { NewFeedback } from '../services/cloud/feedbackService';
import * as notificationsApi from '../services/cloud/notificationService';
import * as cardsApi from '../services/cloud/cardService';
import * as plansApi from '../services/cloud/planService';
import * as resetApi from '../services/cloud/resetService';
import * as profileApi from '../services/cloud/profileService';
import * as schedulesApi from '../services/cloud/scheduleService';
import { defaultSettings, PART_ENTITIES, preferencesAfterReset, withDependents, type ResetPart } from '../domain/resets';
import type { Axis, ReportRow } from '../domain/customChart';
import type { SearchFilters, Sort } from '../domain/customQuery';
import * as subcategoriesApi from '../services/cloud/subcategoryService';
import { currentVersion } from '../services/cloud/syncService';
import * as transactionsApi from '../services/cloud/transactionService';
import { cachedTransactions, cacheTransactions, forgetTransactions, forgetUserData, kvGet, kvSet } from '../services/local/localDb';
import { forgetUiPreferences } from '../services/local/uiPreferences';
import { setHapticsEnabled } from '../utils/haptics';
import { setAccentColor } from '../services/accent';
import { themeStore } from '../services/theme';
import { chosenTheme } from '../utils/theme';
import type { QueuedOperation, RunResult } from '../sync/syncQueue';
import type { AppNotification, Category, CategoryBudget, CreditCardDetails, PeriodTotal, RecurringSchedule, SavingsGoal, SummaryRow, TransactionListItem, UserProfile } from '../types/finance';
import { OPERATIONS, type DataSlice, type OpPayload, type OpType, type OperationDefinition } from './operations';
import { CATCH_UP_MS, changesSettings, Freshness, RATES_FRESH_MS, SETTINGS_FRESH_MS, lastSeen } from './freshness';
import * as sync from './syncEngine';
import { showToast } from './toastStore';
import { reuse } from '../utils/reuse';
import { removePin } from './lockStore';
import { forgetSavedUiPreferences, getUiPreferences, loadUiPreferences, subscribeUiPreferences, syncUiPreferences, updateUiPreferences } from './uiPreferencesStore';

export type { OpType } from './operations';
export { OPERATION_LABEL } from './operations';

/**
 * The signed-in person's financial data: the server's numbers plus this device's unsynced changes.
 *
 * Offline-first (Phase 8):
 *  - The last data loaded from the server (the "baseline") is kept in IndexedDB, so the app opens
 *    with it instantly and works without a connection.
 *  - Every change is an operation in the persistent sync queue (syncEngine) and shows at once.
 *    What you see = baseline + every pending operation, replayed in order (operations.ts).
 *  - Online, a change is sent straight away; if the server refuses it, it is undone and the screen
 *    shows why. Without a connection it waits, and is sent in order when the connection returns.
 *  - Balance-changing work always runs in the server's transactional functions, with the
 *    operation id as idempotency key and the item's version for optimistic concurrency.
 */
export interface FinanceState extends DataSlice {
  status: 'idle' | 'loading' | 'ready' | 'error';
  error: string | null;
  userId: string | null;
  email: string;
  avatarUrl: string | null;
  rates: RateSnapshot;
  /** History rows created or edited on this device and not synced yet. */
  pendingRows: TransactionListItem[];
  /** History rows deleted on this device and not synced yet. */
  pendingDeletedIds: string[];
  /** When the data on screen was last loaded from the server (null = never on this device). */
  loadedAt: string | null;
  /** True while showing data saved on this device because the server can't be reached. */
  fromCache: boolean;
  /** The device has a connection, but the last try didn't reach the server. */
  unreachable: boolean;
  /** Increases after every ledger change, so history screens know to re-query. */
  revision: number;
}

export const EMPTY_DATA: DataSlice = {
  profile: null,
  accounts: [],
  categories: [],
  subcategories: [],
  notifications: [],
  recent: [],
  monthTotals: [],
  monthSummary: [],
  budgets: [],
  goals: [],
  cardDetails: [],
  schedules: [],
};

const INITIAL: FinanceState = {
  ...EMPTY_DATA,
  status: 'idle',
  error: null,
  userId: null,
  email: '',
  avatarUrl: null,
  rates: { quotes: [], fetchedAt: null, fromCache: true },
  pendingRows: [],
  pendingDeletedIds: [],
  loadedAt: null,
  fromCache: false,
  unreachable: false,
  revision: 0,
};

let state: FinanceState = INITIAL;
let baseline: DataSlice = EMPTY_DATA;
const listeners = new Set<() => void>();
let session = 0;

function set(patch: Partial<FinanceState>) {
  state = { ...state, ...patch };
  for (const listener of listeners) listener();
}

/** Selectors must return stored values or primitives (not new arrays/objects), as with any useSyncExternalStore. */
export function useFinance<T>(selector: (value: FinanceState) => T): T {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => selector(state),
  );
}

export function getFinanceState(): FinanceState {
  return state;
}

const RECENT_LIMIT = 8;

/* ---------- Loading, the device snapshot and replay ---------- */

interface Snapshot {
  version: 1;
  savedAt: string;
  data: DataSlice;
}

const snapshotKey = (userId: string) => `snapshot:${userId}`;

/** Profile, categories and card limits: see freshness.ts. Everything with money in it is always read. */
const settings = new Freshness(SETTINGS_FRESH_MS);
const caughtUp = new Freshness(CATCH_UP_MS);
const ratesRead = new Freshness(RATES_FRESH_MS);
let caughtUpOn = '';

async function loadServerData(userId: string, email: string, caught: Promise<unknown> | null = null): Promise<DataSlice> {
  const kept = settings.isFresh() && baseline.profile?.id === userId ? baseline : null;
  // Catching up also writes notifications and moves schedules on, so those two are read after it.
  const mine = caught && baseline.profile?.id === userId ? baseline : null;
  const started = settings.begin();
  const month = monthRange(todayKey());
  const [profile, accounts, recent, monthTotals, monthSummary, budgets, goals, cardDetails, schedules, categories, subcategories, notifications] = await Promise.all([
    kept ? kept.profile : profileApi.fetchProfile(userId, email),
    accountsApi.listAccounts(),
    transactionsApi.recentTransactions(RECENT_LIMIT),
    transactionsApi.periodTotals(month.from, month.to),
    plansApi.ledgerSummary(month.from, month.to, 'month'),
    plansApi.listBudgets(),
    plansApi.listGoals(),
    kept ? kept.cardDetails : cardsApi.listCardDetails(),
    mine ? mine.schedules : Promise.resolve(caught).then(() => schedulesApi.listSchedules()),
    kept ? kept.categories : categoriesApi.listCategories(),
    kept ? kept.subcategories : subcategoriesApi.listSubcategories(),
    mine ? mine.notifications : Promise.resolve(caught).then(() => notificationsApi.listNotifications()),
  ]);
  if (!kept) settings.finish(started);
  return { profile, accounts, recent, monthTotals, monthSummary, budgets, goals, cardDetails, schedules, categories, subcategories, notifications };
}

/** The data a list of pending operations produces on top of a baseline (pure; unit-tested). */
export function replayOperations(base: DataSlice, ops: readonly Pick<QueuedOperation, 'opType' | 'payload'>[], userId: string): DataSlice & { pendingRows: TransactionListItem[]; pendingDeletedIds: string[] } {
  let data: DataSlice & { pendingRows: TransactionListItem[]; pendingDeletedIds: string[] } = { ...base, pendingRows: [], pendingDeletedIds: [] };
  for (const op of ops) {
    const definition = OPERATIONS[op.opType as OpType] as OperationDefinition<unknown> | undefined;
    if (definition) data = { ...data, ...definition.apply(data, op.payload, userId) };
  }
  return data;
}

/** Shows baseline + every pending operation, in order (failed ones are left out). */
function replay(): void {
  const next = replayOperations(baseline, sync.pendingOperations(), state.userId ?? '');
  // What came back unchanged keeps its old reference, so only what changed is drawn again.
  const { profile, accounts, categories, subcategories, notifications, recent, monthTotals, monthSummary, budgets, goals, cardDetails, schedules, pendingRows, pendingDeletedIds } = state;
  set(reuse({ profile, accounts, categories, subcategories, notifications, recent, monthTotals, monthSummary, budgets, goals, cardDetails, schedules, pendingRows, pendingDeletedIds }, next));
  applyProfileTheme(state.profile);
}

function applyProfileTheme(profile: UserProfile | null): void {
  if (!profile) return;
  // The profile is the source of truth for the theme across devices.
  const theme = chosenTheme(profile.themePreference, getUiPreferences().followsDeviceTheme);
  if (themeStore.getPreference() !== theme) themeStore.setPreference(theme);
  setAccentColor(profile.accentColor);
}
// "System" picked on another device arrives with the screen preferences.
subscribeUiPreferences(() => applyProfileTheme(state.profile));

async function setBaseline(userId: string, data: DataSlice): Promise<void> {
  baseline = data;
  const loadedAt = new Date().toISOString();
  replay();
  set({ loadedAt, fromCache: false, unreachable: false });
  await kvSet(snapshotKey(userId), { version: 1, savedAt: loadedAt, data } satisfies Snapshot);
  void cacheTransactions(userId, data.recent);
}

/**
 * Runs missed recurring dates on the server before loading (fallback for when the hourly server
 * job is not enabled). Failure never blocks the app; the next start or reconnect tries again.
 */
async function catchUp(): Promise<number> {
  const today = todayKey();
  const started = caughtUp.begin();
  try {
    const created = await schedulesApi.catchUpSchedules();
    caughtUpOn = today;
    caughtUp.finish(started);
    return created;
  } catch {
    // Offline or not yet migrated: balances still load; schedules run next time.
    return 0;
  }
}

/**
 * Reads everything and shows it. Missed recurring dates run at the same time instead of first; when
 * that recorded something, which is rare, the numbers are read again before they are shown.
 */
async function load(userId: string, email: string, mine: number, withCatchUp: boolean): Promise<void> {
  const caught = withCatchUp && !(caughtUp.isFresh() && caughtUpOn === todayKey()) ? catchUp() : null;
  const known = baseline.profile?.id === userId;
  const [created, data] = await Promise.all([caught, loadServerData(userId, email, caught)]);
  const again = created !== null && created > 0;
  const shown = again ? await loadServerData(userId, email) : data;
  if (mine !== session) return;
  await setBaseline(userId, shown);
  if (!caught || again || !known) return;
  // Shown from this device so far: what catching up changed in them.
  const [schedules, notifications] = await Promise.all([schedulesApi.listSchedules(), notificationsApi.listNotifications()]);
  if (mine === session) await setBaseline(userId, { ...baseline, schedules, notifications });
}

/** Links last an hour (profileService); a new one is asked for well before that. */
const AVATAR_LINK_MS = 45 * 60_000;

async function resolveAvatar(profile: UserProfile | null): Promise<string | null> {
  if (!profile?.avatarPath) return null;
  const key = `query:${profile.id}:avatar`; // forgotten with the rest at log out
  try {
    // The same link for as long as it works, so the browser can use the picture it already has.
    const kept = await kvGet<{ path: string; url: string; until: number }>(key);
    if (kept?.path === profile.avatarPath && kept.until > Date.now()) return kept.url;
    const url = await profileApi.avatarUrl(profile.avatarPath);
    void kvSet(key, { path: profile.avatarPath, url, until: Date.now() + AVATAR_LINK_MS });
    return url;
  } catch {
    return null;
  }
}

/** Loads everything for a newly signed-in person: the device copy first, then the server. */
export async function startFinance(userId: string, email: string): Promise<void> {
  const mine = ++session;
  baseline = EMPTY_DATA;
  settings.drop();
  caughtUp.drop();
  ratesRead.drop();
  loadUiPreferences(userId);
  set({ ...INITIAL, status: 'loading', userId, email, rates: cachedRates() });
  await sync.loadQueue(userId);
  const snapshot = await kvGet<Snapshot>(snapshotKey(userId));
  if (mine !== session) return;
  if (snapshot?.version === 1 && snapshot.data.profile?.id === userId) {
    // A copy saved by an older version of the app lacks what was added since.
    baseline = { ...EMPTY_DATA, ...snapshot.data };
    replay();
    set({ status: 'ready', loadedAt: snapshot.savedAt, fromCache: true });
  }
  try {
    void syncUiPreferences();
    // Send what this device saved offline first, so the server's numbers include it.
    await sync.syncNow();
    // The picture and the rates don't wait for the numbers when this device already knows whose they are.
    const early = baseline.profile ? { avatar: resolveAvatar(baseline.profile), path: baseline.profile.avatarPath } : null;
    const reading = loadRates();
    await load(userId, email, mine, true);
    if (mine !== session) return;
    set({ status: 'ready', error: null });
    const [avatarUrl, rates] = await Promise.all([early && early.path === baseline.profile?.avatarPath ? early.avatar : resolveAvatar(baseline.profile), reading]);
    if (mine === session) {
      set({ avatarUrl, rates });
      if (!rates.fromCache) ratesRead.finish(ratesRead.begin());
    }
  } catch (error) {
    if (mine !== session) return;
    const cloud = toCloudError(error, 'Could not load your data.');
    if (cloud.kind === 'network') tryAgainLater(mine);
    if (state.status === 'ready') set({ fromCache: true });
    else
      set({
        status: 'error',
        error: cloud.kind === 'network' ? 'You’re offline. Connect once to load your data.' : cloud.message,
      });
  }
}

export function stopFinance(): void {
  session += 1;
  baseline = EMPTY_DATA;
  sync.unloadQueue();
  lastSeen.clear();
  loadUiPreferences(null);
  set(INITIAL);
}

let lastRefresh = 0;
let retryTimer: ReturnType<typeof setTimeout> | null = null;
const RETRY_MS = 20_000;

/** Says that the server can't be reached, and keeps trying until it can, so the notice goes by itself. */
function tryAgainLater(mine: number): void {
  set({ unreachable: true });
  if (retryTimer !== null) clearTimeout(retryTimer);
  retryTimer = setTimeout(() => {
    retryTimer = null;
    if (mine === session && state.unreachable) void refreshFinance({ force: true });
  }, RETRY_MS);
}

/** For the few things that are never queued: said straight away, instead of after a request that can't work. */
function needsConnection(what: string): void {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) throw new CloudError(`You’re offline. ${what} needs a connection.`, 'network');
}

/** Reloads the server's numbers (on focus / reconnect / after a change) and re-applies pending changes. */
export async function refreshFinance({ force = false } = {}): Promise<void> {
  const mine = session;
  const { userId, email } = state;
  if (!userId) return;
  if (state.status === 'error') {
    await startFinance(userId, email);
    return;
  }
  if (!force && Date.now() - lastRefresh < 15_000) return;
  lastRefresh = Date.now();
  void syncUiPreferences();
  try {
    await load(userId, email, mine, force);
    if (!ratesRead.isFresh()) {
      const started = ratesRead.begin();
      const rates = await loadRates();
      if (mine === session) set({ rates });
      if (!rates.fromCache) ratesRead.finish(started);
    }
  } catch (error) {
    // Keep showing the last good data; the connectivity banner explains the offline state.
    if (mine !== session) return;
    set({ fromCache: true });
    if (toCloudError(error).kind === 'network') tryAgainLater(mine);
  }
}

/* ---------- Sending queued operations ---------- */

/** A change reached the server: what it touched must be read again. */
function noteSent(type: string): void {
  if (changesSettings(type)) settings.drop();
  if (type.startsWith('schedule.')) caughtUp.drop();
}

/** How the engine sends one queued operation (with a one-time rebase for chained offline edits). */
async function runOperation(op: QueuedOperation): Promise<RunResult> {
  const definition = OPERATIONS[op.opType as OpType] as OperationDefinition<unknown> | undefined;
  if (!definition) return { ok: false, kind: 'validation', message: 'Update FinTrack to send this change.' };
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return { ok: false, kind: 'network', message: 'You’re offline.' };
  const { userId, email } = state;
  const context = { userId: userId ?? op.userId, email };
  const send = (version: number | null) => definition.run(op.payload, op.idempotencyKey, version, context);
  try {
    await send(null);
    noteSent(op.opType);
    return { ok: true };
  } catch (error) {
    const cloud = toCloudError(error);
    // A create with a client-made id that "already exists" was sent before: it worked.
    if (cloud.code === '23505' && definition.createsById) {
      noteSent(op.opType);
      return { ok: true };
    }
    if (cloud.kind === 'conflict' && op.rebase && definition.withLatest) {
      try {
        await definition.run(await definition.withLatest(op.payload), op.idempotencyKey, null, context);
        noteSent(op.opType);
        return { ok: true };
      } catch (retryError) {
        const again = toCloudError(retryError);
        return { ok: false, kind: again.kind, message: again.message };
      }
    }
    if (cloud.kind === 'conflict' && op.rebase && definition.versionOf) {
      // The version this edit expected was taken by this device's own earlier queued edit:
      // read the latest version once and send again (the server still checks it).
      try {
        const target = definition.versionOf(op.payload);
        const latest = await currentVersion(target.table, target.column, target.value);
        if (latest !== null) {
          await send(latest);
          noteSent(op.opType);
          return { ok: true };
        }
      } catch (retryError) {
        const again = toCloudError(retryError);
        return { ok: false, kind: again.kind, message: again.message };
      }
    }
    return { ok: false, kind: cloud.kind, message: cloud.message };
  }
}

/** Operations a screen is waiting on right now (that screen shows their outcome). */
const awaited = new Set<string>();
/**
 * How long a screen waits for the server's answer. A quick refusal still shows in the form; after
 * this the change (already on screen and saved in the queue) finishes in the background.
 */
const ANSWER_WAIT_MS = 250;
let refreshTimer: number | null = null;

function scheduleRefresh(): void {
  if (typeof window === 'undefined') return;
  if (refreshTimer !== null) window.clearTimeout(refreshTimer);
  refreshTimer = window.setTimeout(() => {
    refreshTimer = null;
    set({ revision: state.revision + 1 });
    void refreshFinance({ force: true });
  }, 300);
}

sync.configureSync({
  run: runOperation,
  onSynced: (ops) => {
    const deleted = ops.filter((op) => op.opType === 'transaction.delete' || op.opType === 'transaction.deleteMany').flatMap((op) => op.entityId.split(' '));
    if (state.userId && deleted.length > 0) void forgetTransactions(state.userId, deleted);
    if (ops.some((op) => !awaited.has(op.operationId))) scheduleRefresh();
  },
  onFailed: (ops) => {
    replay();
    const unattended = ops.filter((op) => !awaited.has(op.operationId));
    if (unattended.length > 0) {
      set({ revision: state.revision + 1 });
      showToast(`${unattended.length === 1 ? 'A change' : `${unattended.length} changes`} couldn’t sync. Review in Profile, Sync.`, 'error');
    }
  },
});

function requireUser(): { userId: string; email: string; profile: UserProfile } {
  if (!state.userId || !state.profile) throw new CloudError('Your profile is still loading.', 'unknown');
  return { userId: state.userId, email: state.email, profile: state.profile };
}

/**
 * Makes a change: shows it at once, saves it in the queue (IndexedDB), and sends it if online.
 *  - Accepted: the server's numbers are reloaded.
 *  - Refused by the server while the person is on the screen: undone, and the error is thrown.
 *  - No connection: it stays queued (and on screen) and is sent later. Returns 'queued'.
 *  - Slow connection: the screen goes on after ANSWER_WAIT_MS. Returns 'sending'; a refusal then
 *    undoes the change and shows in the notice and in Profile → Sync.
 */
async function mutate<K extends OpType>(type: K, payload: OpPayload<K>, operationId: string): Promise<'synced' | 'queued' | 'sending'> {
  const { userId } = requireUser();
  const definition = OPERATIONS[type] as unknown as OperationDefinition<OpPayload<K>>;
  if (!sync.hasOperation(operationId)) {
    // (A repeated tap / retry of the same change is already queued: just wait for it.)
    await sync.enqueue({ operationId, userId, entityType: definition.entityType, entityId: definition.entityId(payload, userId), opType: type, payload });
    set(definition.apply(state, payload, userId));
    if (definition.ledger) set({ revision: state.revision + 1 });
  }
  awaited.add(operationId);
  let answered: boolean;
  try {
    answered = await Promise.race([sync.syncNow().then(() => true), new Promise<false>((resolve) => setTimeout(() => resolve(false), ANSWER_WAIT_MS))]);
  } finally {
    awaited.delete(operationId);
  }
  if (!answered && sync.operationStatus(operationId)?.status === 'pending') return 'sending';
  const queued = sync.operationStatus(operationId);
  if (!queued) {
    if (definition.ledger) {
      set({ revision: state.revision + 1 });
      void refreshFinance({ force: true });
    } else if (type === 'profile.update' || type === 'category.create' || type === 'category.update') {
      void refreshFinance({ force: true });
    }
    return 'synced';
  }
  if (queued.status === 'failed') {
    await sync.removeOperation(operationId);
    replay();
    throw new CloudError(queued.lastError ?? 'The server refused this change.', queued.failureKind === 'conflict' || queued.failureKind === 'permission' ? queued.failureKind : 'validation');
  }
  if (definition.quiet !== true) {
    showToast(queued.failureKind === 'auth' ? 'Saved here. Sign in again to sync.' : 'Saved here. It will sync later.', 'info');
  }
  return 'queued';
}

/** Discards a failed change for good (its effect is already off the screen). */
export async function discardOperation(operationId: string): Promise<void> {
  await sync.removeOperation(operationId);
  replay();
}

/** Puts a failed change back in line and tries again now. */
export async function retryOperation(operationId: string): Promise<void> {
  await sync.retryFailed(operationId);
  replay();
}

export function syncNow(): Promise<void> {
  return sync.syncNow();
}

/* ---------- Profile ---------- */

export async function saveProfile(patch: profileApi.ProfilePatch): Promise<void> {
  requireUser();
  if (patch.themePreference) themeStore.setPreference(patch.themePreference);
  if (patch.accentColor !== undefined) setAccentColor(patch.accentColor);
  await mutate('profile.update', { patch }, crypto.randomUUID());
}

/** Pictures need a connection (they are files in Storage, not rows). */
export async function setAvatar(image: Blob): Promise<void> {
  const { userId, email, profile } = requireUser();
  needsConnection('Changing your picture');
  const updated = await profileApi.uploadAvatar(userId, email, image, profile.avatarPath);
  baseline = { ...baseline, profile: updated };
  replay();
  set({ avatarUrl: await resolveAvatar(updated) });
}

export async function clearAvatar(): Promise<void> {
  const { userId, email, profile } = requireUser();
  needsConnection('Removing your picture');
  const updated = await profileApi.removeAvatar(userId, email, profile.avatarPath);
  baseline = { ...baseline, profile: updated };
  replay();
  set({ avatarUrl: null });
}

/* ---------- Accounts ---------- */

export async function createAccount(input: accountsApi.NewAccount, operationId: string): Promise<void> {
  await mutate('account.create', { input }, operationId);
}

export async function updateAccount(input: { id: string; name: string; currency: string; expectedVersion: number }, operationId: string): Promise<void> {
  await mutate('account.update', { input }, operationId);
}

export async function adjustBalance(accountId: string, newBalanceMinor: number, note: string, operationId: string): Promise<void> {
  await mutate('account.adjust', { accountId, newBalanceMinor, note }, operationId);
}

/** Removes an account: deleted when unused, archived (history kept) otherwise. */
export async function removeAccount(accountId: string, operationId: string): Promise<'deleted' | 'archived'> {
  const account = state.accounts.find((a) => a.id === accountId);
  await mutate('account.remove', { accountId }, operationId);
  return account && account.entryCount === 0 ? 'deleted' : 'archived';
}

/** Add Account wizard: account + budgets + goals in one server call. */
export async function createAccountWithPlan(input: accountsApi.NewAccount, budgets: readonly accountsApi.PlanBudget[], goals: readonly accountsApi.PlanGoal[], operationId: string): Promise<void> {
  await mutate('account.createWithPlan', { input, budgets: [...budgets], goals: [...goals] }, operationId);
}

/* ---------- Transactions ---------- */

/** Adds or edits an income / expense. `previous` is the row being edited (null for new). */
export async function saveEntry(id: string, entry: OpPayload<'transaction.saveEntry'>['entry'], previous: TransactionListItem | null, operationId: string): Promise<void> {
  await mutate('transaction.saveEntry', { id, entry, previous }, operationId);
}

export async function saveTransfer(id: string, transfer: OpPayload<'transaction.saveTransfer'>['transfer'], previous: TransactionListItem | null, operationId: string): Promise<void> {
  await mutate('transaction.saveTransfer', { id, transfer, previous }, operationId);
}

export async function deleteTransaction(item: TransactionListItem, operationId: string): Promise<void> {
  await mutate('transaction.delete', { item }, operationId);
}

/** All of them or none, also when it is sent later. */
export async function deleteTransactions(items: readonly TransactionListItem[], operationId: string): Promise<void> {
  await mutate('transaction.deleteMany', { items: [...items] }, operationId);
}

/* ---------- Categories ---------- */

export async function createCategory(input: Omit<categoriesApi.NewCategory, 'id'>): Promise<Category> {
  const id = crypto.randomUUID();
  await mutate('category.create', { input: { ...input, id } }, crypto.randomUUID());
  const created = state.categories.find((c) => c.id === id);
  if (!created) throw new CloudError('Could not add the category.', 'unknown');
  return created;
}

/** Renames a category or changes its icon / description. Its transactions stay linked to it. */
export async function updateCategory(input: categoriesApi.CategoryUpdate): Promise<void> {
  const existing = state.categories.find((c) => c.id === input.id);
  await mutate('category.update', { input, expectedVersion: existing?.version ?? null }, crypto.randomUUID());
}

/**
 * Deletes a category and moves or permanently deletes its transactions. Unlike other changes this
 * is never queued offline: the person confirms what the server has right now.
 */
export async function deleteCategory(id: string, removal: categoriesApi.CategoryRemoval, operationId: string): Promise<void> {
  await refile(() => categoriesApi.deleteCategory(id, removal, operationId), (item) => item.categoryId === id);
}

/** Changes the category of many transactions at once, on the server, then forgets the copies of them here. */
async function refile(change: () => Promise<void>, touches: (item: TransactionListItem) => boolean): Promise<void> {
  const { userId } = requireUser();
  needsConnection('Deleting or moving transactions');
  await sync.syncNow();
  if (sync.pendingOperations().length > 0) throw new CloudError('Some changes are not synced yet. Go online and try again.', 'network');
  await change();
  settings.drop();
  const affected = (await cachedTransactions(userId)).filter(touches).map((item) => item.id);
  await forgetTransactions(userId, affected);
  set({ revision: state.revision + 1 });
  await refreshFinance({ force: true });
}

/** The custom report. Read from the server, after sending what is still waiting here, so nothing is missing. */
async function fetchReport<T>(read: () => Promise<T | null>): Promise<T> {
  requireUser();
  needsConnection('Fetching');
  if (sync.pendingOperations().length > 0) await sync.syncNow();
  const found = await read();
  if (found === null) throw new CloudError(NEEDS_UPDATE, 'unknown');
  return found;
}
export const searchTransactions = (filters: SearchFilters, sort: Sort, offset: number): Promise<transactionsApi.SearchPage> => fetchReport(() => transactionsApi.searchTransactions(filters, sort, offset));
export const reportTransactions = (filters: SearchFilters, axis: Axis): Promise<ReportRow[]> => fetchReport(() => transactionsApi.reportTransactions(filters, axis));

/* ---------- Subcategories (Phase 16) ---------- */

/** Whether they can be used at all; asked when they are switched on. */
export async function checkSubcategories(): Promise<boolean> {
  requireUser();
  needsConnection('Turning this on');
  return subcategoriesApi.canHaveSubcategories();
}

/** Adds one, or renames it when the id is already there. */
export async function saveSubcategory(input: { id: string; categoryId: string; name: string }): Promise<void> {
  await mutate('subcategory.save', { input }, crypto.randomUUID());
}

/** The category becomes a subcategory of another one. Its transactions, past ones too, go along. */
export async function categoryToSubcategory(id: string, parentId: string, subcategoryId: string, operationId: string): Promise<void> {
  await refile(() => subcategoriesApi.categoryToSubcategory(id, parentId, subcategoryId, operationId), (item) => item.categoryId === id);
}

/** The subcategory becomes a category of its own. Its transactions, past ones too, go along. */
export async function subcategoryToCategory(id: string, categoryId: string, icon: string, operationId: string): Promise<void> {
  await refile(() => subcategoriesApi.subcategoryToCategory(id, categoryId, icon, operationId), (item) => item.subcategoryId === id);
}

export async function deleteSubcategory(id: string): Promise<void> {
  await mutate('subcategory.delete', { id }, crypto.randomUUID());
}

/* ---------- Notifications ---------- */

export async function markNotificationsRead(ids: readonly string[]): Promise<void> {
  const unread = ids.filter((id) => state.notifications.some((n) => n.id === id && n.readAt === null));
  if (unread.length === 0) return;
  await mutate('notification.read', { ids: unread, at: new Date().toISOString() }, crypto.randomUUID());
}

export async function deleteNotification(id: string): Promise<void> {
  await mutate('notification.delete', { id }, crypto.randomUUID());
}

export async function clearNotifications(until: string): Promise<void> {
  await mutate('notification.clear', { until }, crypto.randomUUID());
}

/* ---------- Feedback ---------- */

/** False when it waits on this device for a connection (which has been said already). */
export async function sendFeedback(input: NewFeedback, operationId: string): Promise<boolean> {
  return (await mutate('feedback.send', { input }, operationId)) !== 'queued';
}

/* ---------- Budgets (Phase 4) ---------- */

export async function setBudget(input: plansApi.BudgetInput, operationId: string): Promise<void> {
  const existing = state.budgets.find((b) => b.categoryId === input.categoryId);
  await mutate('budget.set', { input, expectedVersion: existing?.version ?? null }, operationId);
}

export async function deleteBudget(categoryId: string, operationId: string): Promise<void> {
  await mutate('budget.delete', { categoryId }, operationId);
}

/* ---------- Goals (Phase 4) ---------- */

export async function saveGoal(input: plansApi.GoalInput, operationId: string): Promise<void> {
  const existing = state.goals.find((g) => g.id === input.id);
  await mutate('goal.save', { input, expectedVersion: existing?.version ?? null }, operationId);
}

export async function deleteGoal(id: string, operationId: string): Promise<void> {
  await mutate('goal.delete', { id }, operationId);
}

export async function addContribution(input: plansApi.ContributionInput): Promise<void> {
  await mutate('goal.contribute', { input }, input.id);
}

export async function deleteContribution(goalId: string, contributionId: string, amountMinor: number): Promise<void> {
  await mutate('goal.uncontribute', { goalId, contributionId, amountMinor }, crypto.randomUUID());
}

/* ---------- Credit cards (Phase 5) ---------- */

export async function createCard(input: cardsApi.NewCard, operationId: string): Promise<void> {
  await mutate('card.create', { input }, operationId);
}

export async function updateCard(input: cardsApi.CardUpdate, operationId: string): Promise<void> {
  await mutate('card.update', { input }, operationId);
}

/** Records (or edits, with `previous`) a card payment: source −, card +; never an expense. */
export async function payCard(id: string, payment: cardsApi.CardPayment, previous: TransactionListItem | null, operationId: string): Promise<void> {
  await mutate('card.pay', { id, payment, previous }, operationId);
}

/* ---------- Recurring (Phase 7) ---------- */

export async function saveSchedule(input: schedulesApi.ScheduleInput, operationId: string): Promise<void> {
  const existing = state.schedules.find((s) => s.id === input.id);
  await mutate('schedule.save', { input, expectedVersion: existing?.version ?? null }, operationId);
}

export async function setScheduleStatus(schedule: RecurringSchedule, status: 'active' | 'paused', operationId: string): Promise<void> {
  await mutate('schedule.status', { id: schedule.id, status, expectedVersion: schedule.version }, operationId);
}

export async function deleteSchedule(id: string, operationId: string): Promise<void> {
  await mutate('schedule.delete', { id }, operationId);
}

/* ---------- Resets and deleting the account (Phase 18) ---------- */

/** Settings only: card order, hidden cards, theme and the like. Nothing with money in it, and not the PIN. */
export async function resetSettings(): Promise<void> {
  requireUser();
  updateUiPreferences(defaultSettings);
  setHapticsEnabled(true);
  themeStore.setPreference(chosenTheme('system', false));
  setAccentColor(null);
  await mutate('profile.update', { patch: { themePreference: 'system', accentColor: null } }, crypto.randomUUID());
}

export async function checkResets(): Promise<boolean> {
  needsConnection('This');
  return resetApi.resetsReady();
}

/**
 * Clears parts of the data, or all of it. Never queued: the person confirms it now, and it happens now.
 * What this device still holds of it is forgotten too, then everything is read again.
 */
export async function resetData(picked: readonly ResetPart[] | 'everything', keepBalances: boolean): Promise<void> {
  const { userId, email } = requireUser();
  needsConnection('Resetting');
  const parts = picked === 'everything' ? picked : withDependents(picked);
  await sync.syncNow();
  if (parts !== 'everything' && sync.pendingOperations().length > 0) throw new CloudError('Some changes are not synced yet. Go online and try again.', 'network');
  await resetApi.resetData(parts, keepBalances);
  session += 1; // what is still being read is from before
  await sync.dropOperations((op) => parts === 'everything' || parts.some((part) => PART_ENTITIES[part].includes(op.entityType)));
  updateUiPreferences(() => preferencesAfterReset(parts));
  await forgetUserData(userId);
  lastSeen.clear();
  if (parts === 'everything') await resetSettings().catch(() => undefined);
  const revision = state.revision + 1;
  await startFinance(userId, email);
  set({ revision });
}

/**
 * Deletes the person's data and login on the server, then every trace of them on this device. Other logins
 * saved here are left alone. Signing out is up to the caller.
 */
export async function deleteUserAccount(confirmation: string): Promise<void> {
  const { userId } = requireUser();
  needsConnection('Deleting your account');
  if (!(await resetApi.resetsReady())) throw new CloudError(NEEDS_UPDATE, 'validation');
  try {
    if (state.profile?.avatarPath) await clearAvatar();
    await resetApi.deletePictures(userId);
    await resetApi.deleteMyAccount(confirmation);
  } catch (error) {
    void refreshFinance({ force: true });
    throw error;
  }
  stopFinance();
  await sync.deleteQueue(userId);
  await forgetUserData(userId);
  forgetUiPreferences(userId);
  removePin();
}

// Keep the type imports used by consumers of FinanceState stable.
export type { AccountWithBalance, AppNotification, CategoryBudget, CreditCardDetails, PeriodTotal, SavingsGoal, SummaryRow };

/**
 * On log out: removes this person's offline copy from the device, unless changes are still waiting
 * to sync (then everything stays, so nothing is lost; it syncs at the next sign-in here).
 */
export async function forgetThisDevice(): Promise<void> {
  const { userId } = state;
  if (!userId) return;
  const status = sync.getSyncStatus();
  if (status.pending > 0 || status.failed.length > 0) return;
  await forgetSavedUiPreferences(userId);
  await forgetUserData(userId);
}
