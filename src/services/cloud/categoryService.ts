import { getSupabase } from '../../lib/supabaseClient';
import type { Category, CategoryKind } from '../../types/finance';
import { CloudError, ensureOk, isMissingRelationError } from './cloudErrors';
import { asRow, asRows, bool, int, str, strOrNull, type Row } from './rows';

const COLUMNS = 'id, user_id, kind, name, description, icon, is_default, archived_at, version, created_at, updated_at';

function toCategory(row: Row): Category {
  return {
    id: str(row, 'id'),
    userId: str(row, 'user_id'),
    kind: str(row, 'kind') === 'income' ? 'income' : 'expense',
    name: str(row, 'name'),
    description: str(row, 'description'),
    icon: str(row, 'icon'),
    isDefault: bool(row, 'is_default'),
    archivedAt: strOrNull(row, 'archived_at'),
    version: int(row, 'version'),
    createdAt: str(row, 'created_at'),
    updatedAt: str(row, 'updated_at'),
  };
}

/** All categories (archived ones too, so old transactions keep their labels). Defaults first. */
export async function listCategories(): Promise<Category[]> {
  const data = ensureOk(
    await getSupabase().from('categories').select(COLUMNS).order('is_default', { ascending: false }).order('created_at', { ascending: true }),
    'Could not load categories.',
  );
  return asRows(data).map(toCategory);
}

export interface NewCategory {
  id: string;
  kind: CategoryKind;
  name: string;
  description: string;
  icon: string;
}

/** The owner is set by the database (auth.uid()); the client cannot choose it. */
export async function createCategory(input: NewCategory): Promise<Category> {
  const data = ensureOk(
    await getSupabase()
      .from('categories')
      .insert({ id: input.id, kind: input.kind, name: input.name.trim(), description: input.description.trim(), icon: input.icon })
      .select(COLUMNS)
      .single(),
    'Could not add the category.',
  );
  return toCategory(asRow(data));
}

export type CategoryUpdate = Pick<NewCategory, 'id' | 'name' | 'description' | 'icon'>;

/** Uses the existing column grant (name, description, icon); RLS limits it to the person's own rows. */
export async function updateCategory(input: CategoryUpdate, expectedVersion: number | null): Promise<void> {
  let query = getSupabase().from('categories').update({ name: input.name.trim(), description: input.description.trim(), icon: input.icon }).eq('id', input.id);
  if (expectedVersion !== null) query = query.eq('version', expectedVersion);
  const changed = asRows(ensureOk(await query.select('id'), 'Could not save the category.'));
  if (changed.length === 0) throw new CloudError('This category was changed on another device. Reload and try again.', 'conflict', '40001');
}

export interface CategoryUsage {
  transactions: number;
  schedules: number;
}

/** What deleting a category would affect; null until the Phase 10 migration has run. */
export async function categoryUsage(id: string): Promise<CategoryUsage | null> {
  const result = await getSupabase().rpc('category_usage', { p_id: id });
  if (result.error && isMissingRelationError(result.error)) return null;
  const row = asRows(ensureOk(result, 'Could not check this category.'))[0];
  return row ? { transactions: int(row, 'transaction_count'), schedules: int(row, 'schedule_count') } : { transactions: 0, schedules: 0 };
}

/** Whether the categories everyone starts with can be deleted; false until the Phase 15 migration has run. */
export async function canDeleteBuiltIn(): Promise<boolean> {
  const result = await getSupabase().rpc('built_in_categories_can_go');
  if (result.error && isMissingRelationError(result.error)) return false;
  return ensureOk(result, 'Could not check this category.') === true;
}

export type CategoryRemoval = { mode: 'move'; targetId: string } | { mode: 'purge'; confirmedCount: number };

/** Deletes a category and moves or permanently deletes its transactions, all in one database transaction. */
export async function deleteCategory(id: string, removal: CategoryRemoval, operationId: string): Promise<void> {
  ensureOk(
    await getSupabase().rpc('delete_category', {
      p_id: id,
      p_mode: removal.mode,
      p_target_id: removal.mode === 'move' ? removal.targetId : null,
      p_expected_count: removal.mode === 'purge' ? removal.confirmedCount : null,
      p_operation_id: operationId,
    }),
    'Could not delete the category.',
  );
}

/** Archives a category and leaves its transactions as they are: past transactions keep their category name. */
export async function archiveCategory(id: string): Promise<void> {
  ensureOk(await getSupabase().from('categories').update({ archived_at: new Date().toISOString() }).eq('id', id).eq('is_default', false), 'Could not delete the category.');
}
