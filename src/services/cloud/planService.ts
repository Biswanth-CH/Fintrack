import { getSupabase } from '../../lib/supabaseClient';
import type { AccountKind, CategoryBudget, DateKey, GoalContribution, SavingsGoal, SummaryRow } from '../../types/finance';
import type { MinorUnits } from '../../types/money';
import { ensureOk } from './cloudErrors';
import { asRows, int, minor, minorOrNull, str, strOrNull, type Row } from './rows';

/* ---------- Budgets ---------- */

function toBudget(row: Row): CategoryBudget {
  const amount = minorOrNull(row, 'amount_minor');
  const basisPoints = minorOrNull(row, 'basis_points');
  return {
    id: str(row, 'id'),
    userId: str(row, 'user_id'),
    categoryId: str(row, 'category_id'),
    currency: str(row, 'currency'),
    rule: str(row, 'mode') === 'percent' ? { mode: 'percent', basisPoints: basisPoints ?? 0 } : { mode: 'fixed', amountMinor: amount ?? 0 },
    version: int(row, 'version'),
    createdAt: str(row, 'created_at'),
    updatedAt: str(row, 'updated_at'),
  };
}

export async function listBudgets(): Promise<CategoryBudget[]> {
  const data = ensureOk(
    await getSupabase().from('category_budgets').select('id, user_id, category_id, currency, mode, amount_minor, basis_points, version, created_at, updated_at').is('deleted_at', null),
    'Could not load budgets.',
  );
  return asRows(data).map(toBudget);
}

export interface BudgetInput {
  id: string;
  categoryId: string;
  currency: string;
  rule: CategoryBudget['rule'];
}

/** Creates the category's budget or changes the existing one (past transactions are never touched). */
export async function setBudget(input: BudgetInput, expectedVersion: number | null, operationId: string): Promise<void> {
  ensureOk(
    await getSupabase().rpc('set_budget', {
      p_id: input.id,
      p_category_id: input.categoryId,
      p_mode: input.rule.mode,
      p_amount_minor: input.rule.mode === 'fixed' ? input.rule.amountMinor : null,
      p_basis_points: input.rule.mode === 'percent' ? input.rule.basisPoints : null,
      p_currency: input.currency,
      p_expected_version: expectedVersion,
      p_operation_id: operationId,
    }),
    'Could not save the budget.',
  );
}

export async function deleteBudget(categoryId: string, operationId: string): Promise<void> {
  ensureOk(await getSupabase().rpc('delete_budget', { p_category_id: categoryId, p_operation_id: operationId }), 'Could not remove the budget.');
}

/* ---------- Goals ---------- */

const GOAL_COLUMNS = 'id, user_id, name, currency, target_minor, due_on, account_id, notes, achieved_at, version, created_at, updated_at';

export async function listGoals(): Promise<SavingsGoal[]> {
  const supabase = getSupabase();
  const [goals, progress] = await Promise.all([
    supabase.from('savings_goals').select(GOAL_COLUMNS).is('deleted_at', null).order('created_at', { ascending: true }),
    supabase.from('goal_progress').select('goal_id, saved_minor'),
  ]);
  const saved = new Map(asRows(ensureOk(progress, 'Could not load goal progress.')).map((row) => [str(row, 'goal_id'), minor(row, 'saved_minor')]));
  return asRows(ensureOk(goals, 'Could not load goals.')).map((row) => ({
    id: str(row, 'id'),
    userId: str(row, 'user_id'),
    name: str(row, 'name'),
    currency: str(row, 'currency'),
    targetMinor: minor(row, 'target_minor'),
    dueOn: strOrNull(row, 'due_on'),
    accountId: strOrNull(row, 'account_id'),
    notes: str(row, 'notes'),
    achievedAt: strOrNull(row, 'achieved_at'),
    savedMinor: saved.get(str(row, 'id')) ?? 0,
    version: int(row, 'version'),
    createdAt: str(row, 'created_at'),
    updatedAt: str(row, 'updated_at'),
  }));
}

export interface GoalInput {
  id: string;
  name: string;
  currency: string;
  targetMinor: MinorUnits;
  dueOn: DateKey | null;
  accountId: string | null;
  notes: string;
  /** Only when creating: what is already saved (recorded as the first contribution). */
  startingMinor: MinorUnits;
}

export async function saveGoal(input: GoalInput, expectedVersion: number | null, operationId: string): Promise<void> {
  ensureOk(
    await getSupabase().rpc('save_goal', {
      p_id: input.id,
      p_name: input.name,
      p_currency: input.currency,
      p_target_minor: input.targetMinor,
      p_due_on: input.dueOn,
      p_account_id: input.accountId,
      p_notes: input.notes,
      p_starting_minor: input.startingMinor,
      p_expected_version: expectedVersion,
      p_operation_id: operationId,
    }),
    'Could not save the goal.',
  );
}

export async function deleteGoal(id: string, operationId: string): Promise<void> {
  ensureOk(await getSupabase().rpc('delete_goal', { p_id: id, p_operation_id: operationId }), 'Could not delete the goal.');
}

export async function listContributions(goalId: string): Promise<GoalContribution[]> {
  const data = ensureOk(
    await getSupabase()
      .from('goal_contributions')
      .select('id, goal_id, amount_minor, occurred_on, note, source, transaction_id, created_at')
      .eq('goal_id', goalId)
      .order('occurred_on', { ascending: false })
      .order('created_at', { ascending: false }),
    'Could not load contributions.',
  );
  return asRows(data).map((row) => {
    const source = str(row, 'source');
    return {
      id: str(row, 'id'),
      goalId: str(row, 'goal_id'),
      amountMinor: minor(row, 'amount_minor'),
      occurredOn: str(row, 'occurred_on'),
      note: str(row, 'note'),
      source: source === 'starting' || source === 'transaction' || source === 'recurring' ? source : 'manual',
      transactionId: strOrNull(row, 'transaction_id'),
      createdAt: str(row, 'created_at'),
    };
  });
}

export interface ContributionInput {
  id: string;
  goalId: string;
  amountMinor: MinorUnits;
  occurredOn: DateKey;
  note: string;
  transactionId: string | null;
}

/** Retry-safe: the same id is stored once. Negative amounts take money out of the goal. */
export async function addContribution(input: ContributionInput): Promise<void> {
  ensureOk(
    await getSupabase().rpc('add_goal_contribution', {
      p_id: input.id,
      p_goal_id: input.goalId,
      p_amount_minor: input.amountMinor,
      p_occurred_on: input.occurredOn,
      p_note: input.note,
      p_transaction_id: input.transactionId,
    }),
    'Could not save the contribution.',
  );
}

export async function deleteContribution(id: string): Promise<void> {
  ensureOk(await getSupabase().rpc('delete_goal_contribution', { p_id: id }), 'Could not remove the contribution.');
}

/* ---------- Period summary ---------- */

const ACCOUNT_KINDS: readonly AccountKind[] = ['cash', 'bank', 'wallet', 'credit_card'];

/** Income / expense totals grouped by bucket, category, account and currency (null dates = all time). */
export async function ledgerSummary(from: DateKey | null, to: DateKey | null, bucket: 'day' | 'month'): Promise<SummaryRow[]> {
  const data = ensureOk(await getSupabase().rpc('ledger_summary', { p_from: from, p_to: to, p_bucket: bucket }), 'Could not load the summary.');
  return asRows(data).map((row) => {
    const kind = str(row, 'account_kind') as AccountKind;
    return {
      bucket: str(row, 'bucket'),
      kind: str(row, 'kind') === 'income' ? 'income' : 'expense',
      categoryId: strOrNull(row, 'category_id'),
      categoryName: strOrNull(row, 'category_name'),
      categoryIcon: strOrNull(row, 'category_icon'),
      accountId: str(row, 'account_id'),
      accountName: str(row, 'account_name'),
      accountKind: ACCOUNT_KINDS.includes(kind) ? kind : 'bank',
      currency: str(row, 'currency'),
      totalMinor: minor(row, 'total_minor'),
      entryCount: int(row, 'entry_count'),
    };
  });
}
