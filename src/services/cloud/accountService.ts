import type { AccountWithBalance } from '../../domain/ledger';
import { getSupabase } from '../../lib/supabaseClient';
import type { AccountKind } from '../../types/finance';
import type { MinorUnits } from '../../types/money';
import { ensureOk } from './cloudErrors';
import { asRows, bool, int, minor, str, strOrNull, type Row } from './rows';

const ACCOUNT_KINDS: readonly AccountKind[] = ['cash', 'bank', 'wallet', 'credit_card'];

function toAccount(row: Row, balance?: { balanceMinor: MinorUnits; entryCount: number }): AccountWithBalance {
  const kind = str(row, 'kind') as AccountKind;
  return {
    id: str(row, 'id'),
    userId: str(row, 'user_id'),
    name: str(row, 'name'),
    kind: ACCOUNT_KINDS.includes(kind) ? kind : 'bank',
    currency: str(row, 'currency'),
    isDefaultCash: bool(row, 'is_default_cash'),
    archivedAt: strOrNull(row, 'archived_at'),
    version: int(row, 'version'),
    createdAt: str(row, 'created_at'),
    updatedAt: str(row, 'updated_at'),
    balanceMinor: balance?.balanceMinor ?? 0,
    entryCount: balance?.entryCount ?? 0,
  };
}

const ACCOUNT_COLUMNS = 'id, user_id, name, kind, currency, is_default_cash, archived_at, version, created_at, updated_at';

/** Every account (archived ones included, for history) with its balance derived from the ledger. */
export async function listAccounts(): Promise<AccountWithBalance[]> {
  const supabase = getSupabase();
  const [accounts, balances] = await Promise.all([
    supabase.from('accounts').select(ACCOUNT_COLUMNS).order('created_at', { ascending: true }),
    supabase.from('account_balances').select('account_id, balance_minor, entry_count'),
  ]);
  const balanceById = new Map(
    asRows(ensureOk(balances, 'Could not load balances.')).map((row) => [str(row, 'account_id'), { balanceMinor: minor(row, 'balance_minor'), entryCount: int(row, 'entry_count') }]),
  );
  return asRows(ensureOk(accounts, 'Could not load your accounts.')).map((row) => toAccount(row, balanceById.get(str(row, 'id'))));
}

export interface NewAccount {
  id: string;
  name: string;
  kind: Exclude<AccountKind, 'credit_card'>;
  currency: string;
  openingBalanceMinor: MinorUnits;
}

/** Creates the account and its opening balance in one database transaction (retry-safe by operation id). */
export async function createAccount(input: NewAccount, operationId: string): Promise<void> {
  ensureOk(
    await getSupabase().rpc('create_account', {
      p_id: input.id,
      p_name: input.name,
      p_kind: input.kind,
      p_currency: input.currency,
      p_opening_balance_minor: input.openingBalanceMinor,
      p_operation_id: operationId,
    }),
    'Could not create the account.',
  );
}

export async function updateAccount(input: { id: string; name: string; currency: string; expectedVersion: number }, operationId: string): Promise<void> {
  ensureOk(
    await getSupabase().rpc('update_account', {
      p_id: input.id,
      p_name: input.name,
      p_currency: input.currency,
      p_expected_version: input.expectedVersion,
      p_operation_id: operationId,
    }),
    'Could not save the account.',
  );
}

/** Records an auditable "balance adjustment" transaction for the difference (never overwrites history). */
export async function adjustBalance(accountId: string, newBalanceMinor: MinorUnits, note: string, operationId: string): Promise<void> {
  ensureOk(
    await getSupabase().rpc('adjust_account_balance', { p_account_id: accountId, p_new_balance_minor: newBalanceMinor, p_note: note, p_operation_id: operationId }),
    'Could not adjust the balance.',
  );
}

/** Deletes an unused account or archives one with history. Cash and accounts holding money are refused by the server. */
export async function removeAccount(accountId: string, operationId: string): Promise<'deleted' | 'archived'> {
  const data = ensureOk(await getSupabase().rpc('remove_account', { p_id: accountId, p_operation_id: operationId }), 'Could not remove the account.');
  return data === 'archived' ? 'archived' : 'deleted';
}

export interface PlanBudget {
  id: string;
  categoryId: string;
  currency: string;
  rule: { mode: 'fixed'; amountMinor: MinorUnits } | { mode: 'percent'; basisPoints: number };
}

export interface PlanGoal {
  id: string;
  name: string;
  targetMinor: MinorUnits;
  dueOn: string | null;
  startingMinor: MinorUnits;
}

/** Add Account wizard: the account, its budgets and goals in ONE database transaction (retry-safe). */
export async function createAccountWithPlan(input: NewAccount, budgets: readonly PlanBudget[], goals: readonly PlanGoal[], operationId: string): Promise<void> {
  ensureOk(
    await getSupabase().rpc('create_account_with_plan', {
      p_id: input.id,
      p_name: input.name,
      p_kind: input.kind,
      p_currency: input.currency,
      p_opening_balance_minor: input.openingBalanceMinor,
      p_budgets: budgets.map((b) => ({
        id: b.id,
        category_id: b.categoryId,
        mode: b.rule.mode,
        amount_minor: b.rule.mode === 'fixed' ? b.rule.amountMinor : null,
        basis_points: b.rule.mode === 'percent' ? b.rule.basisPoints : null,
        currency: b.currency,
      })),
      p_goals: goals.map((g) => ({ id: g.id, name: g.name, target_minor: g.targetMinor, due_on: g.dueOn, starting_minor: g.startingMinor })),
      p_operation_id: operationId,
    }),
    'Could not create the account.',
  );
}
