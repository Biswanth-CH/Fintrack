import { getSupabase } from '../../lib/supabaseClient';
import type { Subcategory } from '../../types/finance';
import { ensureOk, isMissingRelationError } from './cloudErrors';
import { asRows, str } from './rows';

/** The database can't keep them yet: noticed whenever they are read. */
let missing = false;
export const subcategoriesMissing = (): boolean => missing;

async function read(): Promise<Subcategory[] | null> {
  const result = await getSupabase().from('subcategories').select('id, category_id, name').is('archived_at', null).order('created_at', { ascending: true });
  missing = Boolean(result.error && isMissingRelationError(result.error));
  if (missing) return null;
  return asRows(ensureOk(result, 'Could not load subcategories.')).map((row) => ({ id: str(row, 'id'), categoryId: str(row, 'category_id'), name: str(row, 'name') }));
}

/** In the order they were added. None until the Phase 16 migration has run. */
export async function listSubcategories(): Promise<Subcategory[]> {
  return (await read()) ?? [];
}

/** Whether the database can keep subcategories (Phase 16). */
export async function canHaveSubcategories(): Promise<boolean> {
  return (await read()) !== null;
}

/** Adds one, or gives it a new name. Sending it twice changes nothing. */
export async function saveSubcategory(input: Subcategory): Promise<void> {
  ensureOk(await getSupabase().rpc('save_subcategory', { p_id: input.id, p_category_id: input.categoryId, p_name: input.name }), 'Could not save the subcategory.');
}

/** The category and everything in it goes under `parentId`, labelled with its name. */
export async function categoryToSubcategory(id: string, parentId: string, subcategoryId: string, operationId: string): Promise<void> {
  ensureOk(await getSupabase().rpc('category_to_subcategory', { p_id: id, p_parent_id: parentId, p_subcategory_id: subcategoryId, p_operation_id: operationId }), 'Could not move the category.');
}

/** A new category takes over the subcategory's name and transactions. */
export async function subcategoryToCategory(id: string, categoryId: string, icon: string, operationId: string): Promise<void> {
  ensureOk(await getSupabase().rpc('subcategory_to_category', { p_id: id, p_category_id: categoryId, p_icon: icon, p_operation_id: operationId }), 'Could not make it a category.');
}

/** Its transactions stay in the category. */
export async function deleteSubcategory(id: string): Promise<void> {
  ensureOk(await getSupabase().rpc('delete_subcategory', { p_id: id }), 'Could not delete the subcategory.');
}
