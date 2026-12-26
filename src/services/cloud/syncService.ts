import { getSupabase } from '../../lib/supabaseClient';
import { ensureOk } from './cloudErrors';
import { asRows, int } from './rows';

/** Tables whose `version` the offline queue may re-read before retrying its own chained edit. */
export type VersionedTable = 'transactions' | 'accounts' | 'savings_goals' | 'category_budgets' | 'recurring_schedules' | 'categories';

/**
 * Current version of one of the person's rows (RLS limits it to their own), or null if it is gone.
 * Used only when a queued edit conflicts with an earlier queued edit from this same device.
 */
export async function currentVersion(table: VersionedTable, column: 'id' | 'category_id', value: string): Promise<number | null> {
  let query = getSupabase().from(table).select('version').eq(column, value);
  if (table === 'category_budgets') query = query.is('deleted_at', null);
  const rows = asRows(ensureOk(await query.limit(1), 'Could not check the latest version.'));
  const row = rows[0];
  return row ? int(row, 'version') : null;
}

/** The same for several transactions. The ones that are gone are left out. */
export async function currentVersions(ids: readonly string[]): Promise<Map<string, number>> {
  const found = new Map<string, number>();
  for (let start = 0; start < ids.length; start += 100) {
    const rows = asRows(ensureOk(await getSupabase().from('transactions').select('id,version').in('id', ids.slice(start, start + 100)), 'Could not check the latest version.'));
    for (const row of rows) found.set(String(row.id), int(row, 'version'));
  }
  return found;
}
