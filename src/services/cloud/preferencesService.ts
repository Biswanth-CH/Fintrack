import { getSupabase } from '../../lib/supabaseClient';
import { ensureOk, isMissingRelationError } from './cloudErrors';

export type RemotePreferences = { supported: false } | { supported: true; value: Record<string, unknown> | null };

const asObject = (value: unknown): Record<string, unknown> => (typeof value === 'object' && value !== null && !Array.isArray(value) ? (value as Record<string, unknown>) : {});

/** The person's saved screen preferences; `supported: false` until the Phase 10 migration has run. */
export async function fetchPreferences(userId: string): Promise<RemotePreferences> {
  const result = await getSupabase().from('user_preferences').select('preferences').eq('user_id', userId).limit(1);
  if (result.error && isMissingRelationError(result.error)) return { supported: false };
  const rows = ensureOk(result, 'Could not load your preferences.') as { preferences: unknown }[] | null;
  const row = rows?.[0];
  return { supported: true, value: row ? asObject(row.preferences) : null };
}

/** Saves only the settings in `patch`; the others stay as they are on the server. */
export async function savePreferences(patch: Record<string, unknown>): Promise<void> {
  ensureOk(await getSupabase().rpc('save_user_preferences', { p_patch: patch }), 'Could not save your preferences.');
}
