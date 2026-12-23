import type { CurrencyCode, MinorUnits } from './money';

/**
 * FinTrack domain model (Phase 0 contracts). These mirror the database design in
 * notes/PHASE0_AUDIT.md §8; the tables arrive phase by phase. Ids are UUIDs generated on the
 * device, so a record created offline keeps the same id when it reaches Supabase.
 */

export type Uuid = string;
/** Calendar date in the user's time zone, "YYYY-MM-DD". */
export type DateKey = string;
/** ISO 8601 timestamp with offset. */
export type Timestamp = string;

/** Fields every synchronised, user-owned record carries. */
export interface Versioned {
  id: Uuid;
  userId: Uuid;
  /** Incremented by the server on every change; used for optimistic concurrency. */
  version: number;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export type ThemePreference = 'light' | 'dark' | 'system';

export interface UserProfile {
  id: Uuid;
  email: string;
  fullName: string;
  avatarPath: string | null;
  baseCurrency: CurrencyCode;
  themePreference: ThemePreference;
  /** Custom accent colour (#RRGGBB) or null for FinTrack green (Phase 9). */
  accentColor: string | null;
  joinedAt: Timestamp;
  version: number;
}

/* ---------- Accounts (Phase 2) ---------- */

/** `credit_card` accounts are liabilities and are shown in their own section. */
export type AccountKind = 'cash' | 'bank' | 'wallet' | 'credit_card';

export interface Account extends Versioned {
  name: string;
  kind: AccountKind;
  currency: CurrencyCode;
  /** The mandatory, non-deletable default Cash account (exactly one per user). */
  isDefaultCash: boolean;
  archivedAt: Timestamp | null;
}

export interface CreditCardDetails {
  accountId: Uuid;
  creditLimitMinor: MinorUnits;
  /** Day of month 1–31 (clamped to month length), optional. */
  statementDay: number | null;
  dueDay: number | null;
  notes: string;
}

/* ---------- Ledger (Phase 3) ---------- */

/**
 * The logical operation. Only `income` and `expense` count in income/expense reports;
 * transfers, card payments and adjustments move money without being income or spending.
 */
export type TransactionKind = 'income' | 'expense' | 'transfer' | 'card_payment' | 'adjustment' | 'opening_balance';

/** A label only — the money always moves through an identifiable account. */
export type PaymentMethod = 'cash' | 'upi' | 'bank' | 'credit_card';

export interface Transaction extends Versioned {
  kind: TransactionKind;
  description: string;
  notes: string;
  occurredOn: DateKey;
  categoryId: Uuid | null;
  /** Name/icon at the time, so deleting or renaming a category never rewrites history. */
  categoryNameSnapshot: string | null;
  paymentMethod: PaymentMethod | null;
  /** Retries of the same logical request share this key; the server applies it once. */
  idempotencyKey: string;
  recurringScheduleId: Uuid | null;
  deletedAt: Timestamp | null;
}

/**
 * One account movement of a transaction, signed from the account's point of view:
 * + money into a cash/bank account, − money out. For a credit card, − means more owed.
 * A transfer has two entries (possibly different currencies, linked by the recorded rate).
 */
export interface LedgerEntry {
  id: Uuid;
  transactionId: Uuid;
  accountId: Uuid;
  amountMinor: MinorUnits;
  currency: CurrencyCode;
}

export type CategoryKind = 'income' | 'expense';

export interface Category extends Versioned {
  kind: CategoryKind;
  name: string;
  description: string;
  /** Icon name from lucide-react. */
  icon: string;
  isDefault: boolean;
  archivedAt: Timestamp | null;
}

/** An extra label within one category (Phase 16). Totals and budgets go by the category. */
export interface Subcategory {
  id: Uuid;
  categoryId: Uuid;
  name: string;
}

/* ---------- Budgets and goals (Phase 4) ---------- */

export type BudgetRule = { mode: 'fixed'; amountMinor: MinorUnits } | { mode: 'percent'; basisPoints: number };

/** One live budget per expense category; it covers all accounts. */
export interface CategoryBudget extends Versioned {
  categoryId: Uuid;
  currency: CurrencyCode;
  rule: BudgetRule;
}

export interface SavingsGoal extends Versioned {
  name: string;
  currency: CurrencyCode;
  targetMinor: MinorUnits;
  dueOn: DateKey | null;
  accountId: Uuid | null;
  notes: string;
  achievedAt: Timestamp | null;
  /** Derived on the server from contributions (linked deleted transactions excluded). */
  savedMinor: MinorUnits;
}

export interface GoalContribution {
  id: Uuid;
  goalId: Uuid;
  amountMinor: MinorUnits;
  occurredOn: DateKey;
  note: string;
  source: 'starting' | 'manual' | 'transaction' | 'recurring';
  transactionId: Uuid | null;
  createdAt: Timestamp;
}

/** One row of ledger_summary(): income or expense total for a bucket/category/account/currency. */
export interface SummaryRow {
  bucket: DateKey;
  kind: 'income' | 'expense';
  categoryId: Uuid | null;
  categoryName: string | null;
  categoryIcon: string | null;
  accountId: Uuid;
  accountName: string;
  accountKind: AccountKind;
  currency: CurrencyCode;
  totalMinor: MinorUnits;
  entryCount: number;
}

/* ---------- Recurring + notifications (Phase 7) ---------- */

export type Frequency = 'daily' | 'weekly' | 'monthly' | 'yearly';

export interface RecurringSchedule extends Versioned {
  name: string;
  kind: 'income' | 'expense';
  amountMinor: MinorUnits;
  currency: CurrencyCode;
  accountId: Uuid;
  categoryId: Uuid;
  subcategoryId?: Uuid | null;
  description: string;
  paymentMethod: PaymentMethod | null;
  goalId: Uuid | null;
  frequency: Frequency;
  startOn: DateKey;
  endOn: DateKey | null;
  anchorDay: number;
  nextRunOn: DateKey | null;
  lastRunOn: DateKey | null;
  timeZone: string;
  status: 'active' | 'paused' | 'ended';
}

export interface RecurringRun {
  id: Uuid;
  scheduleId: Uuid;
  runOn: DateKey;
  status: 'created' | 'failed';
  transactionId: Uuid | null;
  message: string;
}

export interface AppNotification {
  id: Uuid;
  userId: Uuid;
  kind: string;
  title: string;
  body: string;
  entityType: 'transaction' | 'account' | 'goal' | 'budget' | 'schedule' | null;
  entityId: Uuid | null;
  /** Unique per user: a retried job can never create the same notification twice. */
  dedupeKey: string;
  readAt: Timestamp | null;
  createdAt: Timestamp;
}

/* ---------- Offline sync queue (Phase 8): see src/sync/syncQueue.ts ---------- */

/* ---------- History rows (Phase 3) ---------- */

/** One row of the history: an operation with the account side(s) it moved. */
export interface TransactionListItem {
  id: Uuid;
  kind: TransactionKind;
  occurredOn: DateKey;
  description: string;
  notes: string;
  categoryId: Uuid | null;
  categoryName: string | null;
  categoryIcon: string | null;
  subcategoryId?: Uuid | null;
  subcategoryName?: string | null;
  paymentMethod: PaymentMethod | null;
  /** Destination units per 1 source unit for a cross-currency transfer. */
  transferRate: string | null;
  version: number;
  createdAt: Timestamp;
  /** Income/expense/adjustment account, or the SOURCE of a transfer (signed amount). */
  primary: { accountId: Uuid; accountName: string; amountMinor: MinorUnits; currency: CurrencyCode } | null;
  /** DESTINATION of a transfer. */
  counter: { accountId: Uuid; accountName: string; amountMinor: MinorUnits; currency: CurrencyCode } | null;
  /** True while an optimistic change is on its way to the server. */
  pending?: boolean;
}

export interface PeriodTotal {
  kind: 'income' | 'expense';
  currency: CurrencyCode;
  totalMinor: MinorUnits;
}
