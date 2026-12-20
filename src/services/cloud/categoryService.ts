import { getSupabase } from '../../lib/supabaseClient';
import type { Category, CategoryKind } from '../../types/finance';
import { ensureOk } from './cloudErrors';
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

/** Categories are archived, never deleted: past transactions keep their category name. */
export async function archiveCategory(id: string): Promise<void> {
  ensureOk(await getSupabase().from('categories').update({ archived_at: new Date().toISOString() }).eq('id', id).eq('is_default', false), 'Could not delete the category.');
}
