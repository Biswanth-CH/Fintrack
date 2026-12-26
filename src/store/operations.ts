import { isBalanceRecord } from '../domain/transactionQuery';
import { entryEffect, monthRange, todayKey, type AccountWithBalance, type ValidEntry, type ValidTransfer } from '../domain/ledger';
import * as accountsApi from '../services/cloud/accountService';
import * as cardsApi from '../services/cloud/cardService';
import * as categoriesApi from '../services/cloud/categoryService';
import * as feedbackApi from '../services/cloud/feedbackService';
import * as notificationsApi from '../services/cloud/notificationService';
import * as plansApi from '../services/cloud/planService';
import * as profileApi from '../services/cloud/profileService';
import * as schedulesApi from '../services/cloud/scheduleService';
import * as subcategoriesApi from '../services/cloud/subcategoryService';
import { currentVersions, type VersionedTable } from '../services/cloud/syncService';
import * as transactionsApi from '../services/cloud/transactionService';
import type { AppNotification, Category, CategoryBudget, CreditCardDetails, PeriodTotal, RecurringSchedule, SavingsGoal, Subcategory, SummaryRow, TransactionListItem, UserProfile } from '../types/finance';
import type { MinorUnits } from '../types/money';
import { addMinor, subtractMinor } from '../utils/money';

/**
 * Every change FinTrack can make, as data (Phase 8). Each operation has a serializable payload
 * (it is stored in the offline queue) and two halves:
 *  - `apply`: how the change looks on this device, as a pure function of the data. The store
 *    replays every pending operation over the server's latest data, so it must not read anything
 *    but its arguments.
 *  - `run`: how it is sent to the server (always the same transactional function, with the
 *    operation id as idempotency key).
 */

export interface DataSlice {
  profile: UserProfile | null;
  accounts: AccountWithBalance[];
  categories: Category[];
  /** Deleted ones left out. */
  subcategories: Subcategory[];
  notifications: AppNotification[];
  recent: TransactionListItem[];
  monthTotals: PeriodTotal[];
  monthSummary: SummaryRow[];
  budgets: CategoryBudget[];
  goals: SavingsGoal[];
  cardDetails: CreditCardDetails[];
  schedules: RecurringSchedule[];
}

export interface PendingView {
  pendingRows: TransactionListItem[];
  pendingDeletedIds: string[];
}

export type View = DataSlice & PendingView;

export interface RunContext {
  userId: string;
  email: string;
}

export interface OperationDefinition<P> {
  entityType: string;
  entityId: (payload: P, userId: string) => string;
  apply: (view: View, payload: P, userId: string) => Partial<View>;
  /** `version` replaces the payload's expected version when the queue rebases a chained edit. */
  run: (payload: P, operationId: string, version: number | null, context: RunContext) => Promise<void>;
  /** Changes balances / history (history screens re-query after it). */
  ledger: boolean;
  /** Where to re-read the latest version when this device's own earlier queued edit made it stale. */
  versionOf?: (payload: P) => { table: VersionedTable; column: 'id' | 'category_id'; value: string };
  /** The same for a change to several rows: its payload with their latest versions. */
  withLatest?(payload: P): Promise<P>;
  /** Creates a row with a client id: "already exists" on a retry means it already worked. */
  createsById?: boolean;
  /** No "saved on this device" toast (background housekeeping such as marking read). */
  quiet?: boolean;
}

const RECENT_LIMIT = 8;
const nowIso = () => new Date().toISOString();

/* ---------- Pure helpers over a view ---------- */

type Change = { accountId: string; deltaMinor: MinorUnits };

function withBalanceChanges(accounts: AccountWithBalance[], changes: readonly Change[]): AccountWithBalance[] {
  return accounts.map((account) => {
    const deltas = changes.filter((change) => change.accountId === account.id).map((change) => change.deltaMinor);
    return deltas.length === 0 ? account : { ...account, balanceMinor: addMinor(account.balanceMinor, ...deltas), entryCount: account.entryCount + 1 };
  });
}

/** Balance changes that undo an existing history row. */
export function reversal(item: TransactionListItem | null): Change[] {
  if (!item) return [];
  return [item.primary, item.counter].flatMap((part) => (part ? [{ accountId: part.accountId, deltaMinor: subtractMinor(0, part.amountMinor) }] : []));
}

function inThisMonth(day: string): boolean {
  const month = monthRange(todayKey());
  return day >= month.from && day <= month.to;
}

/** Adds (or, with a negative amount, removes) an income / expense in this month's totals and summary. */
function countInMonth(view: View, kind: 'income' | 'expense', categoryId: string | null, accountId: string, currency: string, amountMinor: MinorUnits, occurredOn: string): Pick<View, 'monthTotals' | 'monthSummary'> {
  if (!inThisMonth(occurredOn) || amountMinor === 0) return { monthTotals: view.monthTotals, monthSummary: view.monthSummary };
  const step = amountMinor > 0 ? 1 : -1;
  const totalsMatch = view.monthTotals.find((t) => t.kind === kind && t.currency === currency);
  const monthTotals = totalsMatch
    ? view.monthTotals.map((t) => (t === totalsMatch ? { ...t, totalMinor: addMinor(t.totalMinor, amountMinor) } : t))
    : [...view.monthTotals, { kind, currency, totalMinor: amountMinor }];
  const match = view.monthSummary.find((r) => r.kind === kind && r.categoryId === categoryId && r.accountId === accountId && r.currency === currency);
  let monthSummary: SummaryRow[];
  if (match) {
    monthSummary = view.monthSummary
      .map((r) => (r === match ? { ...r, totalMinor: addMinor(r.totalMinor, amountMinor), entryCount: Math.max(0, r.entryCount + step) } : r))
      .filter((r) => r.entryCount > 0 || r.totalMinor !== 0);
  } else if (amountMinor > 0) {
    const account = view.accounts.find((a) => a.id === accountId);
    const category = view.categories.find((c) => c.id === categoryId);
    monthSummary = [
      ...view.monthSummary,
      {
        bucket: monthRange(todayKey()).from,
        kind,
        categoryId,
        categoryName: category?.name ?? null,
        categoryIcon: category?.icon ?? null,
        accountId,
        accountName: account?.name ?? '',
        accountKind: account?.kind ?? 'bank',
        currency,
        totalMinor: amountMinor,
        entryCount: 1,
      },
    ];
  } else {
    monthSummary = view.monthSummary;
  }
  return { monthTotals, monthSummary };
}

function uncount(view: View, item: TransactionListItem | null): Pick<View, 'monthTotals' | 'monthSummary'> {
  if (!item || (item.kind !== 'income' && item.kind !== 'expense') || !item.primary) return { monthTotals: view.monthTotals, monthSummary: view.monthSummary };
  return countInMonth(view, item.kind, item.categoryId, item.primary.accountId, item.primary.currency, -Math.abs(item.primary.amountMinor), item.occurredOn);
}

function newestFirst(a: TransactionListItem, b: TransactionListItem): number {
  return b.occurredOn.localeCompare(a.occurredOn) || b.createdAt.localeCompare(a.createdAt);
}

function showRow(view: View, row: TransactionListItem): Partial<View> {
  return {
    recent: [row, ...view.recent.filter((r) => r.id !== row.id)].sort(newestFirst).slice(0, RECENT_LIMIT),
    pendingRows: [...view.pendingRows.filter((r) => r.id !== row.id), row],
    pendingDeletedIds: view.pendingDeletedIds.filter((id) => id !== row.id),
  };
}

function hideRow(view: View, id: string): Partial<View> {
  return {
    recent: view.recent.filter((r) => r.id !== id),
    pendingRows: view.pendingRows.filter((r) => r.id !== id),
    pendingDeletedIds: [...view.pendingDeletedIds.filter((x) => x !== id), id],
  };
}

/** Deleting one row. A balance adjustment or opening balance only leaves the lists: the balance stays as it is. */
function withoutRow(view: View, item: TransactionListItem): Partial<View> {
  if (isBalanceRecord(item)) return hideRow(view, item.id);
  const before = currentRow(view, item);
  return { accounts: withBalanceChanges(view.accounts, reversal(before)), ...uncount(view, before), ...hideRow(view, item.id) };
}

/** The row being edited as this device currently shows it (an earlier offline edit wins). */
function currentRow(view: View, previous: TransactionListItem | null): TransactionListItem | null {
  if (!previous) return null;
  return view.pendingRows.find((r) => r.id === previous.id) ?? previous;
}

function accountRow(userId: string, input: { id: string; name: string; kind: AccountWithBalance['kind']; currency: string }, balanceMinor: MinorUnits): AccountWithBalance {
  const now = nowIso();
  return {
    id: input.id,
    userId,
    name: input.name.trim(),
    kind: input.kind,
    currency: input.currency,
    isDefaultCash: false,
    archivedAt: null,
    version: 1,
    createdAt: now,
    updatedAt: now,
    balanceMinor,
    entryCount: balanceMinor === 0 ? 0 : 1,
  };
}

function nameOf(view: View, accountId: string): { name: string; currency: string } {
  const account = view.accounts.find((a) => a.id === accountId);
  return { name: account?.name ?? '', currency: account?.currency ?? '' };
}

const TX_VERSION = (id: string) => ({ table: 'transactions' as const, column: 'id' as const, value: id });

/* ---------- Payloads ---------- */

type EntryPayload = { id: string; entry: ValidEntry; previous: TransactionListItem | null };
type TransferPayload = { id: string; transfer: ValidTransfer; previous: TransactionListItem | null };
type PlanPayload = { input: accountsApi.NewAccount; budgets: accountsApi.PlanBudget[]; goals: accountsApi.PlanGoal[] };
type AccountEdit = { id: string; name: string; currency: string; expectedVersion: number };
type CardPayPayload = { id: string; payment: cardsApi.CardPayment; previous: TransactionListItem | null };

function define<P>(definition: OperationDefinition<P>): OperationDefinition<P> {
  return definition;
}

/* ---------- The registry ---------- */

export const OPERATIONS = {
  'profile.update': define<{ patch: profileApi.ProfilePatch }>({
    entityType: 'profile',
    entityId: (_p, userId) => userId,
    ledger: false,
    apply: (view, { patch }) => {
      const profile = view.profile;
      if (!profile) return {};
      return {
        profile: {
          ...profile,
          fullName: patch.fullName !== undefined ? patch.fullName.trim().slice(0, 120) : profile.fullName,
          baseCurrency: patch.baseCurrency ?? profile.baseCurrency,
          themePreference: patch.themePreference ?? profile.themePreference,
          accentColor: patch.accentColor !== undefined ? patch.accentColor : profile.accentColor,
        },
      };
    },
    run: async ({ patch }, _op, _v, { userId, email }) => {
      await profileApi.updateProfile(userId, email, patch);
    },
  }),

  'account.create': define<{ input: accountsApi.NewAccount }>({
    entityType: 'account',
    entityId: (p) => p.input.id,
    ledger: true,
    apply: (view, { input }, userId) => (view.accounts.some((a) => a.id === input.id) ? {} : { accounts: [...view.accounts, accountRow(userId, input, input.openingBalanceMinor)] }),
    run: ({ input }, op) => accountsApi.createAccount(input, op),
  }),

  'account.createWithPlan': define<PlanPayload>({
    entityType: 'account',
    entityId: (p) => p.input.id,
    ledger: true,
    apply: (view, { input, budgets, goals }, userId) => {
      const now = nowIso();
      return {
        accounts: view.accounts.some((a) => a.id === input.id) ? view.accounts : [...view.accounts, accountRow(userId, input, input.openingBalanceMinor)],
        budgets: [
          ...view.budgets.filter((b) => !budgets.some((n) => n.categoryId === b.categoryId)),
          ...budgets.map((b): CategoryBudget => ({ id: b.id, userId, categoryId: b.categoryId, currency: b.currency, rule: b.rule, version: 1, createdAt: now, updatedAt: now })),
        ],
        goals: [
          ...view.goals.filter((g) => !goals.some((n) => n.id === g.id)),
          ...goals.map(
            (g): SavingsGoal => ({
              id: g.id,
              userId,
              name: g.name.trim(),
              currency: input.currency,
              targetMinor: g.targetMinor,
              dueOn: g.dueOn,
              accountId: input.id,
              notes: '',
              achievedAt: null,
              savedMinor: g.startingMinor,
              version: 1,
              createdAt: now,
              updatedAt: now,
            }),
          ),
        ],
      };
    },
    run: ({ input, budgets, goals }, op) => accountsApi.createAccountWithPlan(input, budgets, goals, op),
  }),

  'account.update': define<{ input: AccountEdit }>({
    entityType: 'account',
    entityId: (p) => p.input.id,
    ledger: true,
    apply: (view, { input }) => ({
      accounts: view.accounts.map((a) => (a.id === input.id ? { ...a, name: input.name.trim(), currency: input.currency, version: input.expectedVersion + 1 } : a)),
    }),
    run: ({ input }, op, version) => accountsApi.updateAccount({ ...input, expectedVersion: version ?? input.expectedVersion }, op),
    versionOf: (p) => ({ table: 'accounts', column: 'id', value: p.input.id }),
  }),

  'account.adjust': define<{ accountId: string; newBalanceMinor: MinorUnits; note: string }>({
    entityType: 'account',
    entityId: (p) => p.accountId,
    ledger: true,
    apply: (view, { accountId, newBalanceMinor }) => ({ accounts: view.accounts.map((a) => (a.id === accountId ? { ...a, balanceMinor: newBalanceMinor } : a)) }),
    run: ({ accountId, newBalanceMinor, note }, op) => accountsApi.adjustBalance(accountId, newBalanceMinor, note, op),
  }),

  'account.remove': define<{ accountId: string }>({
    entityType: 'account',
    entityId: (p) => p.accountId,
    ledger: true,
    apply: (view, { accountId }) => ({ accounts: view.accounts.map((a) => (a.id === accountId ? { ...a, archivedAt: a.archivedAt ?? nowIso() } : a)) }),
    run: async ({ accountId }, op) => {
      await accountsApi.removeAccount(accountId, op);
    },
  }),

  'transaction.saveEntry': define<EntryPayload>({
    entityType: 'transaction',
    entityId: (p) => p.id,
    ledger: true,
    apply: (view, { id, entry, previous }) => {
      const before = currentRow(view, previous);
      const category = view.categories.find((c) => c.id === entry.categoryId);
      const kept = before?.categoryId === entry.categoryId ? before.subcategoryId : null;
      const subcategory = view.subcategories.find((s) => s.id === (entry.subcategoryId === undefined ? kept : entry.subcategoryId));
      const signed = entryEffect(entry.kind, entry.amountMinor);
      const accounts = withBalanceChanges(view.accounts, [...reversal(before), { accountId: entry.accountId, deltaMinor: signed }]);
      const afterUncount = { ...view, ...uncount(view, before) };
      const counted = countInMonth(afterUncount, entry.kind, entry.categoryId, entry.accountId, entry.currency, entry.amountMinor, entry.occurredOn);
      const row: TransactionListItem = {
        id,
        kind: entry.kind,
        occurredOn: entry.occurredOn,
        description: entry.description,
        notes: entry.notes,
        categoryId: entry.categoryId,
        categoryName: category?.name ?? null,
        categoryIcon: category?.icon ?? null,
        subcategoryId: subcategory?.id ?? null,
        subcategoryName: subcategory?.name ?? null,
        paymentMethod: entry.paymentMethod,
        transferRate: null,
        version: (before?.version ?? 0) + 1,
        createdAt: before?.createdAt ?? nowIso(),
        primary: { accountId: entry.accountId, accountName: nameOf(view, entry.accountId).name, amountMinor: signed, currency: entry.currency },
        counter: null,
        pending: true,
      };
      return { accounts, ...counted, ...showRow(view, row) };
    },
    run: ({ id, entry, previous }, op, version) => transactionsApi.saveEntry(id, entry, version ?? previous?.version ?? null, op),
    versionOf: (p) => TX_VERSION(p.id),
  }),

  'transaction.saveTransfer': define<TransferPayload>({
    entityType: 'transaction',
    entityId: (p) => p.id,
    ledger: true,
    apply: (view, { id, transfer, previous }) => {
      const before = currentRow(view, previous);
      const from = nameOf(view, transfer.fromAccountId);
      const to = nameOf(view, transfer.toAccountId);
      const accounts = withBalanceChanges(view.accounts, [
        ...reversal(before),
        { accountId: transfer.fromAccountId, deltaMinor: -transfer.fromAmountMinor },
        { accountId: transfer.toAccountId, deltaMinor: transfer.toAmountMinor },
      ]);
      const row: TransactionListItem = {
        id,
        kind: 'transfer',
        occurredOn: transfer.occurredOn,
        description: transfer.description,
        notes: transfer.notes,
        categoryId: null,
        categoryName: null,
        categoryIcon: null,
        paymentMethod: null,
        transferRate: transfer.rate,
        version: (before?.version ?? 0) + 1,
        createdAt: before?.createdAt ?? nowIso(),
        primary: { accountId: transfer.fromAccountId, accountName: from.name, amountMinor: -transfer.fromAmountMinor, currency: from.currency },
        counter: { accountId: transfer.toAccountId, accountName: to.name, amountMinor: transfer.toAmountMinor, currency: to.currency },
        pending: true,
      };
      return { accounts, ...uncount(view, before), ...showRow(view, row) };
    },
    run: ({ id, transfer, previous }, op, version) => transactionsApi.saveTransfer(id, transfer, version ?? previous?.version ?? null, op),
    versionOf: (p) => TX_VERSION(p.id),
  }),

  'transaction.delete': define<{ item: TransactionListItem }>({
    entityType: 'transaction',
    entityId: (p) => p.item.id,
    ledger: true,
    apply: (view, { item }) => withoutRow(view, item),
    run: ({ item }, op, version) => {
      const expected = version ?? item.version;
      return isBalanceRecord(item) ? transactionsApi.deleteTransactions([{ id: item.id, version: expected }], op) : transactionsApi.deleteTransaction(item.id, expected, op);
    },
    versionOf: (p) => TX_VERSION(p.item.id),
  }),

  'transaction.deleteMany': define<{ items: TransactionListItem[] }>({
    entityType: 'transaction',
    entityId: (p) => p.items.map((item) => item.id).join(' '),
    ledger: true,
    apply: (view, { items }) => items.reduce((current, item) => ({ ...current, ...withoutRow(current, item) }), view),
    run: ({ items }, op) => transactionsApi.deleteTransactions(items, op),
    withLatest: async ({ items }) => {
      const versions = await currentVersions(items.map((item) => item.id));
      return { items: items.map((item) => ({ ...item, version: versions.get(item.id) ?? item.version })) };
    },
  }),

  'category.create': define<{ input: categoriesApi.NewCategory }>({
    entityType: 'category',
    entityId: (p) => p.input.id,
    ledger: false,
    createsById: true,
    apply: (view, { input }, userId) => {
      if (view.categories.some((c) => c.id === input.id)) return {};
      const now = nowIso();
      const category: Category = {
        id: input.id,
        userId,
        kind: input.kind,
        name: input.name.trim(),
        description: input.description.trim(),
        icon: input.icon,
        isDefault: false,
        archivedAt: null,
        version: 1,
        createdAt: now,
        updatedAt: now,
      };
      return { categories: [...view.categories, category] };
    },
    run: async ({ input }) => {
      await categoriesApi.createCategory(input);
    },
  }),

  // (Changes queued by an older version of the app carry no expectedVersion: sent without the check.)
  'category.update': define<{ input: categoriesApi.CategoryUpdate; expectedVersion?: number | null }>({
    entityType: 'category',
    entityId: (p) => p.input.id,
    // The name is shown by this month's summary too, so history and reports re-read it.
    ledger: true,
    apply: (view, { input }) => {
      const next = { name: input.name.trim(), description: input.description.trim(), icon: input.icon };
      return {
        categories: view.categories.map((c) => (c.id === input.id ? { ...c, ...next, version: c.version + 1, updatedAt: nowIso() } : c)),
        monthSummary: view.monthSummary.map((r) => (r.categoryId === input.id ? { ...r, categoryName: next.name, categoryIcon: next.icon } : r)),
      };
    },
    run: ({ input, expectedVersion }, _op, version) => categoriesApi.updateCategory(input, version ?? expectedVersion ?? null),
    versionOf: (p) => ({ table: 'categories', column: 'id', value: p.input.id }),
  }),

  'category.archive': define<{ id: string }>({
    entityType: 'category',
    entityId: (p) => p.id,
    ledger: true,
    apply: (view, { id }) => ({
      categories: view.categories.map((c) => (c.id === id ? { ...c, archivedAt: c.archivedAt ?? nowIso() } : c)),
      budgets: view.budgets.filter((b) => b.categoryId !== id),
    }),
    run: ({ id }) => categoriesApi.archiveCategory(id),
  }),

  // Sent through a function that takes the same request twice, so an answer that got lost is no problem.
  'subcategory.save': define<{ input: Subcategory }>({
    entityType: 'subcategory',
    entityId: (p) => p.input.id,
    ledger: true, // history shows the name
    apply: (view, { input }) => ({
      subcategories: view.subcategories.some((s) => s.id === input.id) ? view.subcategories.map((s) => (s.id === input.id ? input : s)) : [...view.subcategories, input],
    }),
    run: ({ input }) => subcategoriesApi.saveSubcategory(input),
  }),

  'subcategory.delete': define<{ id: string }>({
    entityType: 'subcategory',
    entityId: (p) => p.id,
    ledger: true,
    apply: (view, { id }) => ({ subcategories: view.subcategories.filter((s) => s.id !== id) }),
    run: ({ id }) => subcategoriesApi.deleteSubcategory(id),
  }),

  'notification.read': define<{ ids: string[]; at: string }>({
    entityType: 'notification',
    entityId: (p) => p.ids[0] ?? '',
    ledger: false,
    quiet: true,
    apply: (view, { ids, at }) => ({ notifications: view.notifications.map((n) => (ids.includes(n.id) && n.readAt === null ? { ...n, readAt: at } : n)) }),
    run: ({ ids }) => notificationsApi.markRead(ids),
  }),

  'notification.delete': define<{ id: string }>({
    entityType: 'notification',
    entityId: (p) => p.id,
    ledger: false,
    quiet: true,
    apply: (view, { id }) => ({ notifications: view.notifications.filter((n) => n.id !== id) }),
    run: ({ id }) => notificationsApi.deleteNotification(id),
  }),

  'notification.clear': define<{ until: string }>({
    entityType: 'notification',
    entityId: () => '',
    ledger: false,
    quiet: true,
    apply: (view, { until }) => ({ notifications: view.notifications.filter((n) => Date.parse(n.createdAt) > Date.parse(until)) }),
    run: ({ until }) => notificationsApi.clearNotifications(until),
  }),

  'feedback.send': define<{ input: feedbackApi.NewFeedback }>({
    entityType: 'feedback',
    entityId: (p) => p.input.id,
    ledger: false,
    apply: () => ({}),
    run: ({ input }) => feedbackApi.sendFeedback(input),
  }),

  'budget.set': define<{ input: plansApi.BudgetInput; expectedVersion: number | null }>({
    entityType: 'budget',
    entityId: (p) => p.input.categoryId,
    ledger: true,
    apply: (view, { input, expectedVersion }, userId) => {
      const existing = view.budgets.find((b) => b.categoryId === input.categoryId);
      const now = nowIso();
      const next: CategoryBudget = existing
        ? { ...existing, currency: input.currency, rule: input.rule, version: (expectedVersion ?? existing.version) + 1 }
        : { id: input.id, userId, categoryId: input.categoryId, currency: input.currency, rule: input.rule, version: 1, createdAt: now, updatedAt: now };
      return { budgets: [...view.budgets.filter((b) => b.categoryId !== input.categoryId), next] };
    },
    run: ({ input, expectedVersion }, op, version) => plansApi.setBudget(input, version ?? expectedVersion, op),
    versionOf: (p) => ({ table: 'category_budgets', column: 'category_id', value: p.input.categoryId }),
  }),

  'budget.delete': define<{ categoryId: string }>({
    entityType: 'budget',
    entityId: (p) => p.categoryId,
    ledger: true,
    apply: (view, { categoryId }) => ({ budgets: view.budgets.filter((b) => b.categoryId !== categoryId) }),
    run: ({ categoryId }, op) => plansApi.deleteBudget(categoryId, op),
  }),

  'goal.save': define<{ input: plansApi.GoalInput; expectedVersion: number | null }>({
    entityType: 'goal',
    entityId: (p) => p.input.id,
    ledger: true,
    apply: (view, { input, expectedVersion }, userId) => {
      const existing = view.goals.find((g) => g.id === input.id);
      const now = nowIso();
      const next: SavingsGoal = {
        id: input.id,
        userId,
        name: input.name.trim(),
        currency: input.currency,
        targetMinor: input.targetMinor,
        dueOn: input.dueOn,
        accountId: input.accountId,
        notes: input.notes,
        achievedAt: existing?.achievedAt ?? null,
        savedMinor: existing?.savedMinor ?? input.startingMinor,
        version: existing ? (expectedVersion ?? existing.version) + 1 : 1,
        createdAt: existing?.createdAt ?? now,
        updatedAt: now,
      };
      return { goals: existing ? view.goals.map((g) => (g.id === input.id ? next : g)) : [...view.goals, next] };
    },
    run: ({ input, expectedVersion }, op, version) => plansApi.saveGoal(input, version ?? expectedVersion, op),
    versionOf: (p) => ({ table: 'savings_goals', column: 'id', value: p.input.id }),
  }),

  'goal.delete': define<{ id: string }>({
    entityType: 'goal',
    entityId: (p) => p.id,
    ledger: true,
    apply: (view, { id }) => ({ goals: view.goals.filter((g) => g.id !== id) }),
    run: ({ id }, op) => plansApi.deleteGoal(id, op),
  }),

  'goal.contribute': define<{ input: plansApi.ContributionInput }>({
    entityType: 'goal',
    entityId: (p) => p.input.goalId,
    ledger: true,
    apply: (view, { input }) => ({ goals: view.goals.map((g) => (g.id === input.goalId ? { ...g, savedMinor: addMinor(g.savedMinor, input.amountMinor) } : g)) }),
    run: ({ input }) => plansApi.addContribution(input),
  }),

  'goal.uncontribute': define<{ goalId: string; contributionId: string; amountMinor: MinorUnits }>({
    entityType: 'goal',
    entityId: (p) => p.goalId,
    ledger: true,
    apply: (view, { goalId, amountMinor }) => ({ goals: view.goals.map((g) => (g.id === goalId ? { ...g, savedMinor: subtractMinor(g.savedMinor, amountMinor) } : g)) }),
    run: ({ contributionId }) => plansApi.deleteContribution(contributionId),
  }),

  'card.create': define<{ input: cardsApi.NewCard }>({
    entityType: 'account',
    entityId: (p) => p.input.id,
    ledger: true,
    apply: (view, { input }, userId) => {
      const details: CreditCardDetails = { accountId: input.id, creditLimitMinor: input.creditLimitMinor, statementDay: input.statementDay, dueDay: input.dueDay, notes: input.notes };
      return {
        accounts: view.accounts.some((a) => a.id === input.id) ? view.accounts : [...view.accounts, accountRow(userId, { ...input, kind: 'credit_card' }, -input.outstandingMinor)],
        cardDetails: [...view.cardDetails.filter((d) => d.accountId !== input.id), details],
      };
    },
    run: ({ input }, op) => cardsApi.createCard(input, op),
  }),

  'card.update': define<{ input: cardsApi.CardUpdate }>({
    entityType: 'account',
    entityId: (p) => p.input.id,
    ledger: true,
    apply: (view, { input }) => ({
      accounts: view.accounts.map((a) => (a.id === input.id ? { ...a, name: input.name.trim(), version: input.expectedVersion + 1 } : a)),
      cardDetails: view.cardDetails.map((d) =>
        d.accountId === input.id ? { ...d, creditLimitMinor: input.creditLimitMinor, statementDay: input.statementDay, dueDay: input.dueDay, notes: input.notes } : d,
      ),
    }),
    run: ({ input }, op, version) => cardsApi.updateCard({ ...input, expectedVersion: version ?? input.expectedVersion }, op),
    versionOf: (p) => ({ table: 'accounts', column: 'id', value: p.input.id }),
  }),

  'card.pay': define<CardPayPayload>({
    entityType: 'transaction',
    entityId: (p) => p.id,
    ledger: true,
    apply: (view, { id, payment, previous }) => {
      const before = currentRow(view, previous);
      const fromAmount = payment.fromAmountMinor ?? payment.amountMinor;
      const from = nameOf(view, payment.fromAccountId);
      const card = nameOf(view, payment.cardId);
      const accounts = withBalanceChanges(view.accounts, [...reversal(before), { accountId: payment.fromAccountId, deltaMinor: -fromAmount }, { accountId: payment.cardId, deltaMinor: payment.amountMinor }]);
      const row: TransactionListItem = {
        id,
        kind: 'card_payment',
        occurredOn: payment.occurredOn,
        description: before?.description || 'Card payment',
        notes: payment.notes,
        categoryId: null,
        categoryName: null,
        categoryIcon: null,
        paymentMethod: null,
        transferRate: null,
        version: (before?.version ?? 0) + 1,
        createdAt: before?.createdAt ?? nowIso(),
        primary: { accountId: payment.fromAccountId, accountName: from.name, amountMinor: -fromAmount, currency: from.currency },
        counter: { accountId: payment.cardId, accountName: card.name, amountMinor: payment.amountMinor, currency: card.currency },
        pending: true,
      };
      return { accounts, ...showRow(view, row) };
    },
    run: ({ id, payment, previous }, op, version) => cardsApi.payCard(id, payment, version ?? previous?.version ?? null, op),
    versionOf: (p) => TX_VERSION(p.id),
  }),

  'schedule.save': define<{ input: schedulesApi.ScheduleInput; expectedVersion: number | null }>({
    entityType: 'schedule',
    entityId: (p) => p.input.id,
    ledger: true,
    apply: (view, { input, expectedVersion }, userId) => {
      const existing = view.schedules.find((s) => s.id === input.id);
      const now = nowIso();
      const today = todayKey();
      const next: RecurringSchedule = {
        ...input,
        subcategoryId: input.subcategoryId === undefined ? (existing?.categoryId === input.categoryId ? existing.subcategoryId : null) : input.subcategoryId,
        name: input.name.trim(),
        currency: nameOf(view, input.accountId).currency || existing?.currency || '',
        anchorDay: Number(input.startOn.slice(8, 10)),
        nextRunOn: existing?.nextRunOn ?? (input.startOn >= today ? input.startOn : today),
        lastRunOn: existing?.lastRunOn ?? null,
        status: existing?.status ?? 'active',
        userId,
        version: existing ? (expectedVersion ?? existing.version) + 1 : 1,
        createdAt: existing?.createdAt ?? now,
        updatedAt: now,
      };
      return { schedules: existing ? view.schedules.map((s) => (s.id === input.id ? next : s)) : [...view.schedules, next] };
    },
    run: ({ input, expectedVersion }, op, version) => schedulesApi.saveSchedule(input, version ?? expectedVersion, op),
    versionOf: (p) => ({ table: 'recurring_schedules', column: 'id', value: p.input.id }),
  }),

  'schedule.status': define<{ id: string; status: 'active' | 'paused'; expectedVersion: number }>({
    entityType: 'schedule',
    entityId: (p) => p.id,
    ledger: true,
    apply: (view, { id, status, expectedVersion }) => ({ schedules: view.schedules.map((s) => (s.id === id ? { ...s, status, version: expectedVersion + 1 } : s)) }),
    run: ({ id, status, expectedVersion }, op, version) => schedulesApi.setScheduleStatus(id, status, version ?? expectedVersion, op),
    versionOf: (p) => ({ table: 'recurring_schedules', column: 'id', value: p.id }),
  }),

  'schedule.delete': define<{ id: string }>({
    entityType: 'schedule',
    entityId: (p) => p.id,
    ledger: true,
    apply: (view, { id }) => ({ schedules: view.schedules.filter((s) => s.id !== id) }),
    run: ({ id }, op) => schedulesApi.deleteSchedule(id, op),
  }),
};

export type OpType = keyof typeof OPERATIONS;
export type OpPayload<K extends OpType> = (typeof OPERATIONS)[K] extends OperationDefinition<infer P> ? P : never;

/** Human description of a queued change, for the Sync panel. */
export const OPERATION_LABEL: Record<OpType, string> = {
  'profile.update': 'Profile change',
  'account.create': 'New account',
  'account.createWithPlan': 'New account with plan',
  'account.update': 'Account edit',
  'account.adjust': 'Balance adjustment',
  'account.remove': 'Account removal',
  'transaction.saveEntry': 'Income / expense',
  'transaction.saveTransfer': 'Transfer',
  'transaction.delete': 'Deleted transaction',
  'transaction.deleteMany': 'Deleted transactions',
  'category.create': 'New category',
  'category.update': 'Edited category',
  'category.archive': 'Deleted category',
  'subcategory.save': 'Subcategory',
  'subcategory.delete': 'Deleted subcategory',
  'notification.read': 'Notifications read',
  'notification.delete': 'Deleted notification',
  'notification.clear': 'Cleared notifications',
  'feedback.send': 'Feedback',
  'budget.set': 'Budget',
  'budget.delete': 'Removed budget',
  'goal.save': 'Savings goal',
  'goal.delete': 'Deleted goal',
  'goal.contribute': 'Goal contribution',
  'goal.uncontribute': 'Removed contribution',
  'card.create': 'New credit card',
  'card.update': 'Card edit',
  'card.pay': 'Card payment',
  'schedule.save': 'Recurring schedule',
  'schedule.status': 'Schedule paused / resumed',
  'schedule.delete': 'Deleted schedule',
};

/** A short line describing one queued change (for the Sync panel). */
export function describeOperation(opType: string, payload: unknown): string {
  const label = OPERATION_LABEL[opType as OpType] ?? 'Change';
  const p = (typeof payload === 'object' && payload !== null ? payload : {}) as Record<string, unknown>;
  const entry = p.entry as { description?: unknown } | undefined;
  const transfer = p.transfer as { description?: unknown } | undefined;
  const input = p.input as { name?: unknown } | undefined;
  const item = p.item as { description?: unknown } | undefined;
  const detail = [entry?.description, transfer?.description, input?.name, item?.description].find((v): v is string => typeof v === 'string' && v.trim() !== '');
  return detail ? `${label}: ${detail}` : label;
}
