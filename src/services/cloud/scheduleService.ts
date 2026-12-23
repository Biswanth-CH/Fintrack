import { getSupabase } from '../../lib/supabaseClient';
import type { DateKey, Frequency, PaymentMethod, RecurringRun, RecurringSchedule } from '../../types/finance';
import type { MinorUnits } from '../../types/money';
import { ensureOk } from './cloudErrors';
import { asRows, int, minor, str, strOrNull, type Row } from './rows';

/** All of them: naming the subcategory would fail until the Phase 16 migration has run. */
const COLUMNS = '*';

const FREQUENCIES: readonly Frequency[] = ['daily', 'weekly', 'monthly', 'yearly'];

function toSchedule(row: Row): RecurringSchedule {
  const frequency = str(row, 'frequency') as Frequency;
  const status = str(row, 'status');
  return {
    id: str(row, 'id'),
    userId: str(row, 'user_id'),
    name: str(row, 'name'),
    kind: str(row, 'kind') === 'income' ? 'income' : 'expense',
    amountMinor: minor(row, 'amount_minor'),
    currency: str(row, 'currency'),
    accountId: str(row, 'account_id'),
    categoryId: str(row, 'category_id'),
    subcategoryId: strOrNull(row, 'subcategory_id'),
    description: str(row, 'description'),
    paymentMethod: strOrNull(row, 'payment_method') as PaymentMethod | null,
    goalId: strOrNull(row, 'goal_id'),
    frequency: FREQUENCIES.includes(frequency) ? frequency : 'monthly',
    startOn: str(row, 'start_on'),
    endOn: strOrNull(row, 'end_on'),
    anchorDay: int(row, 'anchor_day'),
    nextRunOn: strOrNull(row, 'next_run_on'),
    lastRunOn: strOrNull(row, 'last_run_on'),
    timeZone: str(row, 'time_zone'),
    status: status === 'paused' || status === 'ended' ? status : 'active',
    version: int(row, 'version'),
    createdAt: str(row, 'created_at'),
    updatedAt: str(row, 'updated_at'),
  };
}

export async function listSchedules(): Promise<RecurringSchedule[]> {
  const data = ensureOk(await getSupabase().from('recurring_schedules').select(COLUMNS).is('deleted_at', null).order('created_at', { ascending: true }), 'Could not load schedules.');
  return asRows(data).map(toSchedule);
}

export async function listRuns(scheduleId: string, limit = 20): Promise<RecurringRun[]> {
  const data = ensureOk(
    await getSupabase().from('recurring_runs').select('id, schedule_id, run_on, status, transaction_id, message').eq('schedule_id', scheduleId).order('run_on', { ascending: false }).limit(limit),
    'Could not load the schedule history.',
  );
  return asRows(data).map((row) => ({
    id: str(row, 'id'),
    scheduleId: str(row, 'schedule_id'),
    runOn: str(row, 'run_on'),
    status: str(row, 'status') === 'failed' ? 'failed' : 'created',
    transactionId: strOrNull(row, 'transaction_id'),
    message: str(row, 'message'),
  }));
}

export interface ScheduleInput {
  id: string;
  name: string;
  kind: 'income' | 'expense';
  amountMinor: MinorUnits;
  accountId: string;
  categoryId: string;
  /** Left out: the schedule keeps what it has. */
  subcategoryId?: string | null;
  description: string;
  paymentMethod: PaymentMethod | null;
  goalId: string | null;
  frequency: Frequency;
  startOn: DateKey;
  endOn: DateKey | null;
  timeZone: string;
}

export async function saveSchedule(input: ScheduleInput, expectedVersion: number | null, operationId: string): Promise<void> {
  const subcategory = input.subcategoryId === undefined ? null : { p_subcategory_id: input.subcategoryId };
  ensureOk(
    await getSupabase().rpc(subcategory ? 'save_recurring' : 'save_schedule', {
      ...subcategory,
      p_id: input.id,
      p_name: input.name,
      p_kind: input.kind,
      p_amount_minor: input.amountMinor,
      p_account_id: input.accountId,
      p_category_id: input.categoryId,
      p_description: input.description,
      p_payment_method: input.paymentMethod,
      p_goal_id: input.goalId,
      p_frequency: input.frequency,
      p_start_on: input.startOn,
      p_end_on: input.endOn,
      p_time_zone: input.timeZone,
      p_expected_version: expectedVersion,
      p_operation_id: operationId,
    }),
    'Could not save the schedule.',
  );
}

export async function setScheduleStatus(id: string, status: 'active' | 'paused', expectedVersion: number, operationId: string): Promise<void> {
  ensureOk(await getSupabase().rpc('set_schedule_status', { p_id: id, p_status: status, p_expected_version: expectedVersion, p_operation_id: operationId }), 'Could not update the schedule.');
}

export async function deleteSchedule(id: string, operationId: string): Promise<void> {
  ensureOk(await getSupabase().rpc('delete_schedule', { p_id: id, p_operation_id: operationId }), 'Could not delete the schedule.');
}

/**
 * Runs the signed-in person's missed schedule dates and reminders on the server (start-up and
 * reconnect fallback for when the hourly server job is not enabled). Returns how many were created.
 */
export async function catchUpSchedules(): Promise<number> {
  const data = ensureOk(await getSupabase().rpc('catch_up_schedules'), 'Could not run scheduled transactions.');
  return typeof data === 'number' ? data : 0;
}
