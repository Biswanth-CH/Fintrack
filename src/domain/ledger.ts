import type { Account, AccountKind, Category, CategoryKind, DateKey, PaymentMethod } from '../types/finance';
import type { CurrencyCode, MinorUnits } from '../types/money';
import { currencyInfo } from '../utils/currencies';
import { addMinor, convertMinor, parseAmount, RATE_SCALE } from '../utils/money';

/**
 * Pure business rules shared by the forms and the store. The database enforces the same rules
 * (supabase/migrations, checked by supabase/tests); these give instant feedback and drive
 * optimistic updates, so both must change together.
 */

export interface AccountWithBalance extends Account {
  balanceMinor: MinorUnits;
  /** Number of live ledger entries (0 → the account has no activity yet). */
  entryCount: number;
}

/** Someone who just started: nothing but the cash account everyone gets. False while nothing is loaded. */
export function onlyHasCash(accounts: readonly AccountWithBalance[]): boolean {
  return accounts.length > 0 && accounts.every((account) => account.kind === 'cash');
}

/* ---------- Payment methods ---------- */

/**
 * What people choose from. Bank and UPI pay from the same accounts, so they are one choice, saved as
 * 'upi' (which the database allows for bank and wallet accounts). Older entries saved as 'bank' read the same.
 */
export const PAYMENT_METHODS: readonly { value: PaymentMethod; label: string }[] = [
  { value: 'upi', label: 'Bank' },
  { value: 'credit_card', label: 'Credit Card' },
  { value: 'cash', label: 'Cash' },
];

/** The choice a saved method belongs to. */
export function paymentChoice(method: PaymentMethod | null): PaymentMethod | null {
  return method === 'bank' ? 'upi' : method;
}

export function paymentLabel(method: PaymentMethod): string {
  return PAYMENT_METHODS.find((each) => each.value === paymentChoice(method))?.label ?? method;
}

/** Which account kinds can carry a payment of this method. */
export function accountKindsFor(method: PaymentMethod): readonly AccountKind[] {
  switch (method) {
    case 'cash':
      return ['cash'];
    case 'upi':
      return ['bank', 'wallet'];
    case 'bank':
      return ['bank'];
    case 'credit_card':
      return ['credit_card'];
  }
}

/** Cards take purchases only: income (a refund) cannot be recorded on a card yet. */
export function isPaymentMethodAvailable(method: PaymentMethod, kind: CategoryKind = 'expense'): boolean {
  return !(method === 'credit_card' && kind === 'income');
}

const KIND_ORDER: readonly AccountKind[] = ['bank', 'wallet', 'credit_card', 'cash'];

/** Accounts chosen from the same picker: banks with wallets, cards, cash. */
const PICKER: Record<AccountKind, number> = { bank: 0, wallet: 0, credit_card: 1, cash: 2 };

/** The order someone gave their cards. Ones they never placed come after those, as they were. */
function byPlace(order: readonly string[]): (a: Account, b: Account) => number {
  const place = (account: Account) => {
    const at = order.indexOf(account.id);
    return at < 0 ? order.length : at;
  };
  return (a, b) => PICKER[a.kind] - PICKER[b.kind] || place(a) - place(b);
}

/** Accounts in the order of the payment methods: banks first, cash last. Within one, `order` counts. */
export function inPaymentOrder<T extends Account>(accounts: readonly T[], order: readonly string[] = []): T[] {
  const placed = byPlace(order);
  return [...accounts].sort((a, b) => placed(a, b) || KIND_ORDER.indexOf(a.kind) - KIND_ORDER.indexOf(b.kind));
}

/** What a new transaction starts with: the first method the person has an account for. */
export function defaultPaymentMethod(kind: CategoryKind, accounts: readonly Account[]): PaymentMethod {
  return PAYMENT_METHODS.find(({ value }) => isPaymentMethodAvailable(value, kind) && eligibleAccounts(value, accounts).length > 0)?.value ?? 'cash';
}

/** Active accounts that can be used with `method`, in the person's own `order`. Else banks before wallets, default Cash first. */
export function eligibleAccounts<T extends Account>(method: PaymentMethod, accounts: readonly T[], order: readonly string[] = []): T[] {
  const placed = byPlace(order);
  const kinds = accountKindsFor(method);
  return accounts
    .filter((account) => account.archivedAt === null && kinds.includes(account.kind))
    .sort((a, b) => placed(a, b) || KIND_ORDER.indexOf(a.kind) - KIND_ORDER.indexOf(b.kind) || Number(b.isDefaultCash) - Number(a.isDefaultCash) || a.name.localeCompare(b.name));
}

/**
 * The account to preselect after choosing a payment method: Cash takes the first Cash account,
 * other methods keep the current choice if it is still eligible, else take the first one too.
 */
export function defaultAccountFor<T extends Account>(method: PaymentMethod, accounts: readonly T[], currentId: string | null, order: readonly string[] = []): T | null {
  const eligible = eligibleAccounts(method, accounts, order);
  if (method === 'cash') return eligible[0] ?? null;
  return eligible.find((account) => account.id === currentId) ?? eligible[0] ?? null;
}

/* ---------- Transaction drafts ---------- */

export interface EntryDraft {
  kind: CategoryKind;
  amountText: string;
  description: string;
  occurredOn: DateKey;
  paymentMethod: PaymentMethod | null;
  accountId: string | null;
  categoryId: string | null;
  notes: string;
}

export interface ValidEntry {
  kind: CategoryKind;
  amountMinor: MinorUnits;
  currency: CurrencyCode;
  description: string;
  occurredOn: DateKey;
  paymentMethod: PaymentMethod | null;
  accountId: string;
  categoryId: string | null;
  /** Left out: the transaction keeps what it has. */
  subcategoryId?: string | null;
  notes: string;
}

export type FieldErrors<K extends string> = Partial<Record<K, string>>;
export type ValidationResult<T, K extends string> = { ok: true; value: T } | { ok: false; errors: FieldErrors<K> };

const DATE_KEY = /^\d{4}-\d{2}-\d{2}$/;

export function isValidDateKey(value: string): boolean {
  if (!DATE_KEY.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

export function validateEntry(
  draft: EntryDraft,
  accounts: readonly Account[],
  categories: readonly Category[],
): ValidationResult<ValidEntry, keyof EntryDraft> {
  const errors: FieldErrors<keyof EntryDraft> = {};
  const account = accounts.find((item) => item.id === draft.accountId);

  if (draft.kind === 'expense' && !draft.paymentMethod) errors.paymentMethod = 'Choose how you paid.';
  if (draft.paymentMethod && !isPaymentMethodAvailable(draft.paymentMethod, draft.kind)) errors.paymentMethod = 'Choose a cash, bank or wallet account for income.';

  if (!account) {
    errors.accountId = 'Choose an account.';
  } else if (account.archivedAt !== null) {
    errors.accountId = `The account “${account.name}” has been removed.`;
  } else if (draft.paymentMethod && !accountKindsFor(draft.paymentMethod).includes(account.kind)) {
    errors.accountId = draft.paymentMethod === 'credit_card' ? 'Choose one of your credit cards.' : draft.paymentMethod === 'upi' ? 'Choose a bank or wallet account.' : `${draft.paymentMethod === 'cash' ? 'Cash' : 'Bank'} payments need a ${draft.paymentMethod} account.`;
  }

  let amountMinor = 0;
  if (account) {
    const parsed = parseAmount(draft.amountText, account.currency);
    if (parsed.ok) amountMinor = parsed.amountMinor;
    else errors.amountText = parsed.error;
  } else if (draft.amountText.trim() === '') {
    errors.amountText = 'Enter an amount.';
  }

  const description = draft.description.trim();
  if (!description) errors.description = 'Add a description.';
  else if (description.length > 140) errors.description = 'Keep the description under 140 characters.';
  if (draft.notes.length > 1000) errors.notes = 'Keep notes under 1,000 characters.';
  if (!isValidDateKey(draft.occurredOn)) errors.occurredOn = 'Choose a valid date.';

  if (draft.categoryId) {
    const category = categories.find((item) => item.id === draft.categoryId);
    if (!category) errors.categoryId = 'Choose one of your categories.';
    else if (category.kind !== draft.kind) errors.categoryId = `“${category.name}” is an ${category.kind} category.`;
  } else {
    errors.categoryId = 'Choose a category.';
  }

  if (Object.keys(errors).length > 0 || !account) return { ok: false, errors };
  return {
    ok: true,
    value: {
      kind: draft.kind,
      amountMinor,
      currency: account.currency,
      description,
      occurredOn: draft.occurredOn,
      paymentMethod: draft.paymentMethod,
      accountId: account.id,
      categoryId: draft.categoryId,
      notes: draft.notes,
    },
  };
}

/** The signed balance change an income / expense makes to its account. */
export function entryEffect(kind: CategoryKind, amountMinor: MinorUnits): MinorUnits {
  return kind === 'income' ? amountMinor : -amountMinor;
}

/* ---------- Transfers ---------- */

export interface TransferDraft {
  fromAccountId: string | null;
  toAccountId: string | null;
  amountText: string;
  /** Only for different currencies: what arrived in the destination account. */
  receivedText: string;
  description: string;
  occurredOn: DateKey;
  notes: string;
}

export interface ValidTransfer {
  fromAccountId: string;
  toAccountId: string;
  fromAmountMinor: MinorUnits;
  toAmountMinor: MinorUnits;
  /** Destination units per 1 source unit, decimal string; null for same currency. */
  rate: string | null;
  description: string;
  occurredOn: DateKey;
  notes: string;
}

/**
 * The rate implied by what was sent and received (to per 1 from), exact to RATE_SCALE decimals,
 * e.g. sent $100.00, received ₹8,312.34 → "83.1234000000".
 */
export function impliedRate(fromMinor: MinorUnits, from: CurrencyCode, toMinor: MinorUnits, to: CurrencyCode): string {
  if (fromMinor <= 0 || toMinor <= 0) throw new RangeError('Both amounts must be positive.');
  const fromExp = BigInt(currencyInfo(from).exponent);
  const toExp = BigInt(currencyInfo(to).exponent);
  const numerator = BigInt(toMinor) * 10n ** fromExp * 10n ** BigInt(RATE_SCALE);
  const denominator = BigInt(fromMinor) * 10n ** toExp;
  const scaled = (numerator * 2n + denominator) / (denominator * 2n);
  const digits = scaled.toString().padStart(RATE_SCALE + 1, '0');
  return `${digits.slice(0, -RATE_SCALE)}.${digits.slice(-RATE_SCALE)}`;
}

export function validateTransfer(draft: TransferDraft, accounts: readonly Account[]): ValidationResult<ValidTransfer, keyof TransferDraft> {
  const errors: FieldErrors<keyof TransferDraft> = {};
  const from = accounts.find((item) => item.id === draft.fromAccountId);
  const to = accounts.find((item) => item.id === draft.toAccountId);
  if (!from) errors.fromAccountId = 'Choose the account money leaves.';
  else if (from.archivedAt !== null || from.kind === 'credit_card') errors.fromAccountId = 'Choose an active cash, bank or wallet account.';
  if (!to) errors.toAccountId = 'Choose the account money goes to.';
  else if (to.archivedAt !== null || to.kind === 'credit_card') errors.toAccountId = 'Choose an active cash, bank or wallet account.';
  if (from && to && from.id === to.id) errors.toAccountId = 'Choose two different accounts.';
  if (!isValidDateKey(draft.occurredOn)) errors.occurredOn = 'Choose a valid date.';
  if (!draft.description.trim()) errors.description = 'Add a description.';
  else if (draft.description.trim().length > 140) errors.description = 'Keep the description under 140 characters.';
  if (draft.notes.length > 1000) errors.notes = 'Keep notes under 1,000 characters.';

  let fromAmountMinor = 0;
  let toAmountMinor = 0;
  if (from) {
    const parsed = parseAmount(draft.amountText, from.currency);
    if (parsed.ok) fromAmountMinor = parsed.amountMinor;
    else errors.amountText = parsed.error;
  }
  const crossCurrency = Boolean(from && to && from.currency !== to.currency);
  if (from && to && crossCurrency) {
    const parsed = parseAmount(draft.receivedText, to.currency);
    if (parsed.ok) toAmountMinor = parsed.amountMinor;
    else errors.receivedText = parsed.error === 'Enter an amount.' ? `Enter how much ${to.currency} arrived.` : parsed.error;
  } else {
    toAmountMinor = fromAmountMinor;
  }

  if (Object.keys(errors).length > 0 || !from || !to) return { ok: false, errors };
  return {
    ok: true,
    value: {
      fromAccountId: from.id,
      toAccountId: to.id,
      fromAmountMinor,
      toAmountMinor,
      rate: crossCurrency ? impliedRate(fromAmountMinor, from.currency, toAmountMinor, to.currency) : null,
      description: draft.description.trim(),
      occurredOn: draft.occurredOn,
      notes: draft.notes,
    },
  };
}

/* ---------- Accounts ---------- */

export type RemovalCheck = { allowed: true; outcome: 'delete' | 'archive' } | { allowed: false; reason: string };

/** Mirrors remove_account(): Cash stays forever; money must be moved out first; history is kept. */
export function canRemoveAccount(account: AccountWithBalance): RemovalCheck {
  if (account.isDefaultCash) return { allowed: false, reason: 'Cash is your default account and cannot be removed.' };
  if (account.balanceMinor !== 0) return { allowed: false, reason: 'This account still holds money. Move it out first.' };
  return { allowed: true, outcome: account.entryCount > 0 ? 'archive' : 'delete' };
}

/** Currency can change only while the account has no activity yet (amounts are never re-valued). */
export function canChangeCurrency(account: AccountWithBalance): boolean {
  return account.entryCount === 0;
}

/* ---------- Totals in the base currency ---------- */

export interface RateQuote {
  base: CurrencyCode;
  quote: CurrencyCode;
  /** Units of `quote` per 1 `base`, decimal string. */
  rate: string;
  rateDate: DateKey;
}

/** Rate to convert `from` → `to` from stored quotes (either direction). Never invents a rate. */
export function findRate(from: CurrencyCode, to: CurrencyCode, rates: readonly RateQuote[]): { rate: string; rateDate: DateKey; inverse: boolean } | null {
  if (from === to) return { rate: '1', rateDate: '', inverse: false };
  const direct = rates.find((item) => item.base === from && item.quote === to);
  if (direct) return { rate: direct.rate, rateDate: direct.rateDate, inverse: false };
  const reverse = rates.find((item) => item.base === to && item.quote === from);
  if (reverse) return { rate: reverse.rate, rateDate: reverse.rateDate, inverse: true };
  return null;
}

/** Converts using a found rate; an inverse rate is applied by inverting it exactly to RATE_SCALE decimals. */
export function convertWithQuote(amountMinor: MinorUnits, from: CurrencyCode, to: CurrencyCode, found: { rate: string; inverse: boolean }): MinorUnits {
  if (from === to) return amountMinor;
  if (!found.inverse) return convertMinor(amountMinor, from, to, found.rate);
  // 1 / rate at RATE_SCALE decimals, rounded half up.
  const match = /^(\d+)(?:\.(\d+))?$/.exec(found.rate.trim());
  if (!match) throw new RangeError(`Invalid rate ${found.rate}`);
  const scaledRate = BigInt(`${match[1]}${(match[2] ?? '').slice(0, RATE_SCALE).padEnd(RATE_SCALE, '0')}`);
  const one = 10n ** BigInt(RATE_SCALE * 2);
  const inverted = (one * 2n + scaledRate) / (scaledRate * 2n);
  const digits = inverted.toString().padStart(RATE_SCALE + 1, '0');
  return convertMinor(amountMinor, from, to, `${digits.slice(0, -RATE_SCALE)}.${digits.slice(-RATE_SCALE)}`);
}

export interface BaseTotal {
  totalMinor: MinorUnits;
  currency: CurrencyCode;
  /** Currencies left out because no stored rate exists (never assumed to be 1). */
  missingCurrencies: CurrencyCode[];
  /** Oldest rate date used, so the screen can say how fresh the conversion is. */
  oldestRateDate: DateKey | null;
  /** False when there were amounts but none could be converted (show no number rather than 0). */
  hasValue: boolean;
}

/** Sum of amounts in many currencies, expressed in `base`; amounts without a rate are excluded and reported. */
export function totalInBase(amounts: readonly { amountMinor: MinorUnits; currency: CurrencyCode }[], base: CurrencyCode, rates: readonly RateQuote[]): BaseTotal {
  const parts: MinorUnits[] = [];
  const missing = new Set<CurrencyCode>();
  let oldest: DateKey | null = null;
  for (const { amountMinor, currency } of amounts) {
    if (amountMinor === 0) continue;
    const found = findRate(currency, base, rates);
    if (!found) {
      missing.add(currency);
      continue;
    }
    if (found.rateDate && (oldest === null || found.rateDate < oldest)) oldest = found.rateDate;
    parts.push(convertWithQuote(amountMinor, currency, base, found));
  }
  return { totalMinor: addMinor(...parts), currency: base, missingCurrencies: [...missing].sort(), oldestRateDate: oldest, hasValue: parts.length > 0 || missing.size === 0 };
}

/* ---------- Dates ---------- */

/** Today's date in the device's time zone as YYYY-MM-DD. */
export function todayKey(now: Date = new Date()): DateKey {
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/** First and last day of the month containing `day`. */
export function monthRange(day: DateKey): { from: DateKey; to: DateKey } {
  const [year, month] = day.split('-').map(Number) as [number, number];
  const last = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const mm = String(month).padStart(2, '0');
  return { from: `${year}-${mm}-01`, to: `${year}-${mm}-${String(last).padStart(2, '0')}` };
}
