import type { Category, CategoryBudget, CreditCardDetails, DateKey, Frequency, RecurringSchedule, SavingsGoal, SummaryRow } from '../types/finance';
import type { CurrencyCode, MinorUnits } from '../types/money';
import { addMinor, BASIS_POINTS_PER_WHOLE, percentOfMinor, subtractMinor } from '../utils/money';
import { convertWithQuote, findRate, type AccountWithBalance, type RateQuote } from './ledger';

/**
 * Budgets, goals, credit cards and schedules (Phases 4, 5, 7). Pure rules shared by the screens and
 * the store; the database applies the same rules (supabase/tests/phase4to7.check.mjs), so both
 * change together.
 */

/* ---------- Currency sums ---------- */

export interface ConvertedSum {
  totalMinor: MinorUnits;
  /** Currencies left out because there is no stored rate (never assumed to be 1). */
  missingCurrencies: CurrencyCode[];
}

/** Sums rows into `currency` with stored rates; rows without a rate are reported, not guessed. */
export function sumInCurrency(rows: readonly { totalMinor: MinorUnits; currency: CurrencyCode }[], currency: CurrencyCode, rates: readonly RateQuote[]): ConvertedSum {
  const parts: MinorUnits[] = [];
  const missing = new Set<CurrencyCode>();
  for (const row of rows) {
    const found = findRate(row.currency, currency, rates);
    if (!found) missing.add(row.currency);
    else parts.push(convertWithQuote(row.totalMinor, row.currency, currency, found));
  }
  return { totalMinor: addMinor(...parts), missingCurrencies: [...missing].sort() };
}

/** Whole-number share in basis points (1 % = 100), floored; 0 when the whole is not positive. */
export function shareBasisPoints(partMinor: MinorUnits, wholeMinor: MinorUnits): number {
  if (wholeMinor <= 0 || partMinor <= 0) return 0;
  return Number((BigInt(partMinor) * BigInt(BASIS_POINTS_PER_WHOLE)) / BigInt(wholeMinor));
}

export function formatPercent(basisPoints: number): string {
  const whole = basisPoints / 100;
  return `${Number.isInteger(whole) ? whole : whole.toFixed(whole < 10 ? 1 : 0)}%`;
}

/* ---------- Budgets ---------- */

/** A fixed budget never moves; a percentage budget is that share of the month's eligible income. */
export function budgetLimit(budget: CategoryBudget, monthIncomeMinor: MinorUnits): MinorUnits {
  return budget.rule.mode === 'fixed' ? budget.rule.amountMinor : percentOfMinor(Math.max(0, monthIncomeMinor), budget.rule.basisPoints);
}

export type BudgetStatus = 'none' | 'ok' | 'near' | 'over';

export function budgetStatus(spentMinor: MinorUnits, limitMinor: MinorUnits | null): BudgetStatus {
  if (limitMinor === null) return 'none';
  if (spentMinor > limitMinor) return 'over';
  if (limitMinor > 0 && spentMinor * 100 >= limitMinor * 80) return 'near';
  return limitMinor === 0 && spentMinor > 0 ? 'over' : 'ok';
}

/** What a line needs from a group (domain/uiPreferences.ts). */
export interface GroupLimit {
  id: string;
  name: string;
  icon: string;
  categoryIds: readonly string[];
  currency: CurrencyCode;
  limitMinor: MinorUnits;
}

export interface BudgetLine {
  /** The category, or for a group a stand-in with the group's id, name and icon. */
  category: Category;
  budget: CategoryBudget | null;
  /** In the budget currency (or the base currency when there is no budget). */
  currency: CurrencyCode;
  limitMinor: MinorUnits | null;
  spentMinor: MinorUnits;
  remainingMinor: MinorUnits | null;
  usedBasisPoints: number;
  status: BudgetStatus;
  missingCurrencies: CurrencyCode[];
  /** Only on a group: the categories that share the limit. */
  members?: Category[];
  /** Only on a category with its own budget inside a group. The group's limit already covers it in totals. */
  within?: { id: string; name: string };
}

/**
 * Joins the lines of grouped categories into one line with the group's own limit. A member with its
 * own budget keeps its line as well, marked `within`, so its spending counts towards both.
 */
function joinGroups(lines: readonly BudgetLine[], groups: readonly GroupLimit[], monthRows: readonly SummaryRow[], rates: readonly RateQuote[]): BudgetLine[] {
  const grouped = new Set<string>();
  const joined = groups.flatMap((group): BudgetLine[] => {
    const members = lines.map((line) => line.category).filter((category) => group.categoryIds.includes(category.id));
    const first = members[0];
    if (!first) return [];
    members.forEach((member) => grouped.add(member.id));
    const spent = sumInCurrency(monthRows.filter((row) => row.kind === 'expense' && members.some((member) => member.id === row.categoryId)), group.currency, rates);
    return [
      {
        category: { ...first, id: group.id, name: group.name, icon: group.icon, description: '', isDefault: false, archivedAt: null },
        budget: null,
        currency: group.currency,
        limitMinor: group.limitMinor,
        spentMinor: spent.totalMinor,
        remainingMinor: subtractMinor(group.limitMinor, spent.totalMinor),
        usedBasisPoints: usedShare(spent.totalMinor, group.limitMinor),
        status: budgetStatus(spent.totalMinor, group.limitMinor),
        missingCurrencies: spent.missingCurrencies,
        members,
      },
    ];
  });
  const own = groups.flatMap((group) =>
    lines.filter((line) => line.budget !== null && group.categoryIds.includes(line.category.id)).map((line) => ({ ...line, within: { id: group.id, name: group.name } })),
  );
  return [...joined, ...lines.filter((line) => !grouped.has(line.category.id)), ...own];
}

function usedShare(spentMinor: MinorUnits, limitMinor: MinorUnits | null): number {
  if (limitMinor === null) return 0;
  if (limitMinor === 0) return spentMinor > 0 ? BASIS_POINTS_PER_WHOLE : 0;
  return shareBasisPoints(spentMinor, limitMinor);
}

/**
 * Category lines for one month from that month's summary rows. Income for percentage budgets is
 * income transactions only (transfers, card payments and adjustments never appear in the rows).
 */
export function budgetLines(
  categories: readonly Category[],
  budgets: readonly CategoryBudget[],
  monthRows: readonly SummaryRow[],
  baseCurrency: CurrencyCode,
  rates: readonly RateQuote[],
  groups: readonly GroupLimit[] = [],
): BudgetLine[] {
  const incomeRows = monthRows.filter((row) => row.kind === 'income');
  const lines = categories
    .filter((category) => category.kind === 'expense' && (category.archivedAt === null || budgets.some((b) => b.categoryId === category.id)))
    .map((category) => {
      const budget = budgets.find((b) => b.categoryId === category.id) ?? null;
      const currency = budget?.currency ?? baseCurrency;
      const spent = sumInCurrency(monthRows.filter((row) => row.kind === 'expense' && row.categoryId === category.id), currency, rates);
      const income = budget?.rule.mode === 'percent' ? sumInCurrency(incomeRows, currency, rates) : null;
      const limitMinor = budget ? budgetLimit(budget, income?.totalMinor ?? 0) : null;
      return {
        category,
        budget,
        currency,
        limitMinor,
        spentMinor: spent.totalMinor,
        remainingMinor: limitMinor === null ? null : subtractMinor(limitMinor, spent.totalMinor),
        usedBasisPoints: usedShare(spent.totalMinor, limitMinor),
        status: budgetStatus(spent.totalMinor, limitMinor),
        missingCurrencies: [...new Set([...spent.missingCurrencies, ...(income?.missingCurrencies ?? [])])].sort(),
      };
    });
  const sorted = joinGroups(lines, groups, monthRows, rates)
    .sort((a, b) => Number(b.limitMinor !== null) - Number(a.limitMinor !== null) || b.spentMinor - a.spentMinor || a.category.name.localeCompare(b.category.name));
  // What has its own budget inside a group comes right after that group.
  return sorted.filter((line) => !line.within).flatMap((line) => [line, ...sorted.filter((each) => each.within?.id === line.category.id)]);
}

export interface BudgetOverview {
  currency: CurrencyCode;
  incomeMinor: MinorUnits;
  allocatedMinor: MinorUnits;
  spentMinor: MinorUnits;
  remainingMinor: MinorUnits;
  missingCurrencies: CurrencyCode[];
}

/**
 * Month totals in the base currency: income, total allocated, spent in budgeted categories, remaining.
 * Everything counts once: a budget inside a group is part of that group's limit.
 */
export function budgetOverview(lines: readonly BudgetLine[], monthRows: readonly SummaryRow[], baseCurrency: CurrencyCode, rates: readonly RateQuote[]): BudgetOverview {
  const budgeted = lines.filter((line) => line.limitMinor !== null && !line.within);
  const income = sumInCurrency(monthRows.filter((row) => row.kind === 'income'), baseCurrency, rates);
  const allocated = sumInCurrency(budgeted.map((line) => ({ totalMinor: line.limitMinor ?? 0, currency: line.currency })), baseCurrency, rates);
  const spent = sumInCurrency(budgeted.map((line) => ({ totalMinor: line.spentMinor, currency: line.currency })), baseCurrency, rates);
  return {
    currency: baseCurrency,
    incomeMinor: income.totalMinor,
    allocatedMinor: allocated.totalMinor,
    spentMinor: spent.totalMinor,
    remainingMinor: subtractMinor(allocated.totalMinor, spent.totalMinor),
    missingCurrencies: [...new Set([...income.missingCurrencies, ...allocated.missingCurrencies, ...spent.missingCurrencies, ...budgeted.flatMap((l) => l.missingCurrencies)])].sort(),
  };
}

/* ---------- Goals ---------- */

/** A goal as every screen shows it. */
export interface ShownGoal extends SavingsGoal {
  /** The account whose balance is the saved amount, or null when money is added by hand. */
  follows: AccountWithBalance | null;
  /** What was added by hand. Kept while the goal follows an account, and shown again without it. */
  byHandMinor: MinorUnits;
}

/** Why a goal can't follow this account, or null when it can. Credit cards hold no savings. */
export function followProblem(account: AccountWithBalance, goalId: string | null, currency: CurrencyCode, goals: readonly ShownGoal[]): string | null {
  const other = goals.find((goal) => goal.id !== goalId && goal.follows?.id === account.id);
  if (other) return `${other.name} already follows this account`;
  if (account.currency !== currency) return `This account is in ${account.currency}, the goal in ${currency}`;
  return account.kind === 'credit_card' || account.archivedAt !== null ? 'This account can’t be followed' : null;
}

/**
 * Gives goals that follow an account its balance as their saved amount, worked out here and never
 * stored. One goal per account, so no money counts twice. Without a usable account (removed, other
 * currency) a goal goes back to what was added by hand.
 */
export function followGoals(goals: readonly SavingsGoal[], accounts: readonly AccountWithBalance[], followingIds: readonly string[]): ShownGoal[] {
  const shown: ShownGoal[] = [];
  for (const goal of goals) {
    const account = followingIds.includes(goal.id) ? accounts.find((each) => each.id === goal.accountId) : undefined;
    const follows = account && followProblem(account, goal.id, goal.currency, shown) === null ? account : null;
    shown.push({ ...goal, byHandMinor: goal.savedMinor, follows, savedMinor: follows ? Math.max(0, follows.balanceMinor) : goal.savedMinor });
  }
  return shown;
}

/** Which goals have just reached their target, and the list to remember so each time is celebrated once. */
export function goalCheers(goals: readonly ShownGoal[], cheeredIds: readonly string[]): { reached: ShownGoal[]; cheeredIds: string[] } {
  const full = goals.filter((goal) => goal.follows && goal.savedMinor >= goal.targetMinor);
  const reached = full.filter((goal) => !cheeredIds.includes(goal.id));
  return { reached, cheeredIds: [...cheeredIds.filter((id) => full.some((goal) => goal.id === id)), ...reached.map((goal) => goal.id)] };
}

export interface GoalProgress {
  savedMinor: MinorUnits;
  remainingMinor: MinorUnits;
  /** Capped at 100 % for the bar; `achieved` tells the rest. */
  percentBasisPoints: number;
  achieved: boolean;
  /** Days until the due date (negative when overdue), null without a due date. */
  daysLeft: number | null;
}

export function goalProgress(goal: Pick<SavingsGoal, 'savedMinor' | 'targetMinor' | 'dueOn'>, today: DateKey): GoalProgress {
  const achieved = goal.savedMinor >= goal.targetMinor;
  return {
    savedMinor: goal.savedMinor,
    remainingMinor: Math.max(0, subtractMinor(goal.targetMinor, goal.savedMinor)),
    percentBasisPoints: Math.min(BASIS_POINTS_PER_WHOLE, shareBasisPoints(goal.savedMinor, goal.targetMinor)),
    achieved,
    daysLeft: goal.dueOn ? daysBetween(today, goal.dueOn) : null,
  };
}

/* ---------- Dates ---------- */

function toUtc(day: DateKey): Date {
  return new Date(`${day}T00:00:00Z`);
}

function fromUtc(date: Date): DateKey {
  return date.toISOString().slice(0, 10);
}

export function addDays(day: DateKey, days: number): DateKey {
  const date = toUtc(day);
  date.setUTCDate(date.getUTCDate() + days);
  return fromUtc(date);
}

export function daysBetween(from: DateKey, to: DateKey): number {
  return Math.round((toUtc(to).getTime() - toUtc(from).getTime()) / 86_400_000);
}

/** Day `anchor` of the month `monthsAhead` after `start`'s month, clamped to the month's length. */
function clampedMonthDay(start: DateKey, monthsAhead: number, anchor: number): DateKey {
  const [year, month] = start.split('-').map(Number) as [number, number];
  const first = new Date(Date.UTC(year, month - 1 + monthsAhead, 1));
  const last = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate();
  first.setUTCDate(Math.min(anchor, last));
  return fromUtc(first);
}

/* ---------- Credit cards ---------- */

/** The next due date on or after `today` for a monthly due day (31 → last day of short months). */
export function nextDueDate(dueDay: number, today: DateKey): DateKey {
  const thisMonth = clampedMonthDay(today, 0, dueDay);
  return thisMonth >= today ? thisMonth : clampedMonthDay(today, 1, dueDay);
}

export interface CardBill {
  /** Last day of the billing cycle: purchases after it belong to the next bill. */
  statementOn: DateKey;
  dueOn: DateKey;
}

/** The bill whose payment falls due in `today`'s month; null unless both days are known. */
export function billDueThisMonth(details: CreditCardDetails | undefined, today: DateKey): CardBill | null {
  if (!details?.statementDay || !details.dueDay) return null;
  const dueOn = clampedMonthDay(today, 0, details.dueDay);
  const sameMonth = clampedMonthDay(today, 0, details.statementDay);
  return { statementOn: sameMonth < dueOn ? sameMonth : clampedMonthDay(today, -1, details.statementDay), dueOn };
}

/**
 * What is still to pay on that bill: everything owed now except purchases made after its statement.
 * Payments since then have already lowered what is owed.
 */
export function leftOnBill(outstandingMinor: MinorUnits, purchasesSinceMinor: MinorUnits): MinorUnits {
  return Math.max(0, subtractMinor(outstandingMinor, purchasesSinceMinor));
}

export type CardStatus = 'clear' | 'credit' | 'due_soon' | 'due' | 'outstanding' | 'over_limit';

export interface CardSummary {
  /** What is owed (positive), or a credit balance (negative). */
  outstandingMinor: MinorUnits;
  limitMinor: MinorUnits;
  /** Limit minus what is owed; can be negative over the limit. */
  availableMinor: MinorUnits;
  utilizationBasisPoints: number;
  nextDueOn: DateKey | null;
  status: CardStatus;
}

/** Card figures from its ledger balance (purchases are negative entries, payments positive). */
export function cardSummary(account: AccountWithBalance, details: CreditCardDetails | undefined, today: DateKey): CardSummary {
  const outstandingMinor = subtractMinor(0, account.balanceMinor);
  const limitMinor = details?.creditLimitMinor ?? 0;
  const availableMinor = subtractMinor(limitMinor, Math.max(0, outstandingMinor));
  const nextDueOn = details?.dueDay ? nextDueDate(details.dueDay, today) : null;
  let status: CardStatus;
  if (outstandingMinor < 0) status = 'credit';
  else if (outstandingMinor === 0) status = 'clear';
  else if (availableMinor < 0) status = 'over_limit';
  else if (nextDueOn && daysBetween(today, nextDueOn) <= 3) status = 'due_soon';
  else if (nextDueOn) status = 'due';
  else status = 'outstanding';
  return { outstandingMinor, limitMinor, availableMinor, utilizationBasisPoints: shareBasisPoints(Math.max(0, outstandingMinor), limitMinor), nextDueOn, status };
}

/** Mirrors pay_credit_card(): positive and not above what is owed (partial and full are fine). */
export function validateCardPayment(amountMinor: MinorUnits, outstandingMinor: MinorUnits): string | null {
  if (amountMinor <= 0) return 'Enter an amount greater than zero.';
  if (amountMinor > outstandingMinor) return outstandingMinor <= 0 ? 'Nothing is owed on this card.' : 'That is more than the outstanding balance.';
  return null;
}

/* ---------- Schedules ---------- */

/** The n-th date of a schedule (n = 0 is the start). Same maths as public._occurrence(). */
export function occurrence(start: DateKey, frequency: Frequency, anchorDay: number, n: number): DateKey {
  switch (frequency) {
    case 'daily':
      return addDays(start, n);
    case 'weekly':
      return addDays(start, 7 * n);
    case 'monthly':
      return clampedMonthDay(start, n, anchorDay);
    case 'yearly':
      return clampedMonthDay(start, 12 * n, anchorDay);
  }
}

/** Index of the first date on or after `day`. */
export function firstIndexOnOrAfter(start: DateKey, frequency: Frequency, anchorDay: number, day: DateKey): number {
  if (day <= start) return 0;
  let n = 0;
  if (frequency === 'daily') n = daysBetween(start, day);
  else if (frequency === 'weekly') n = Math.floor(daysBetween(start, day) / 7);
  else {
    const [sy, sm] = start.split('-').map(Number) as [number, number];
    const [dy, dm] = day.split('-').map(Number) as [number, number];
    const months = (dy - sy) * 12 + dm - sm - 1;
    n = frequency === 'monthly' ? months : Math.floor(months / 12);
  }
  n = Math.max(0, n);
  while (occurrence(start, frequency, anchorDay, n) < day) n += 1;
  return n;
}

/** The next `count` dates a schedule will run, from its next run date (respecting the end date). */
export function upcomingRuns(schedule: Pick<RecurringSchedule, 'startOn' | 'frequency' | 'anchorDay' | 'nextRunOn' | 'endOn' | 'status'>, count: number): DateKey[] {
  if (schedule.status !== 'active' || !schedule.nextRunOn) return [];
  const first = firstIndexOnOrAfter(schedule.startOn, schedule.frequency, schedule.anchorDay, schedule.nextRunOn);
  const dates: DateKey[] = [];
  for (let n = first; dates.length < count; n += 1) {
    const date = occurrence(schedule.startOn, schedule.frequency, schedule.anchorDay, n);
    if (schedule.endOn && date > schedule.endOn) break;
    dates.push(date);
  }
  return dates;
}

export const FREQUENCY_LABEL: Record<Frequency, string> = { daily: 'Daily', weekly: 'Weekly', monthly: 'Monthly', yearly: 'Yearly' };

/** The device's IANA time zone, used to decide what "today" means for a schedule. */
export function deviceTimeZone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  } catch {
    return 'UTC';
  }
}

/* ---------- Short summaries (Home) ---------- */

export interface GoalsOverview {
  savedMinor: MinorUnits;
  targetMinor: MinorUnits;
  percentBasisPoints: number;
  achieved: number;
  missingCurrencies: CurrencyCode[];
}

/** All goals together in the base currency. Money saved past a goal's target doesn't count for the others. */
export function goalsOverview(goals: readonly SavingsGoal[], base: CurrencyCode, rates: readonly RateQuote[]): GoalsOverview {
  const saved = sumInCurrency(goals.map((g) => ({ totalMinor: g.savedMinor, currency: g.currency })), base, rates);
  const counted = sumInCurrency(goals.map((g) => ({ totalMinor: Math.min(g.savedMinor, g.targetMinor), currency: g.currency })), base, rates);
  const target = sumInCurrency(goals.map((g) => ({ totalMinor: g.targetMinor, currency: g.currency })), base, rates);
  return {
    savedMinor: saved.totalMinor,
    targetMinor: target.totalMinor,
    percentBasisPoints: Math.min(BASIS_POINTS_PER_WHOLE, shareBasisPoints(counted.totalMinor, target.totalMinor)),
    achieved: goals.filter((g) => g.savedMinor >= g.targetMinor).length,
    missingCurrencies: target.missingCurrencies,
  };
}

/** Active schedules by direction, and the one that runs next. */
export function recurringOverview(schedules: readonly RecurringSchedule[]): { next: RecurringSchedule | null; incomeCount: number; paymentCount: number } {
  const active = schedules.filter((s) => s.status === 'active');
  const upcoming = active.filter((s) => s.nextRunOn !== null).sort((a, b) => (a.nextRunOn ?? '').localeCompare(b.nextRunOn ?? ''));
  return { next: upcoming[0] ?? null, incomeCount: active.filter((s) => s.kind === 'income').length, paymentCount: active.filter((s) => s.kind === 'expense').length };
}
