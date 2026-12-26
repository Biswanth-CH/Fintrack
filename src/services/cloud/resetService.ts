import type { ResetPart } from '../../domain/resets';
import { AVATAR_BUCKET, getSupabase } from '../../lib/supabaseClient';
import { CloudError, ensureOk, isMissingRelationError } from './cloudErrors';

/** Whether the Phase 18 migration has run. */
export async function resetsReady(): Promise<boolean> {
  const result = await getSupabase().rpc('resets_ready');
  if (result.error && isMissingRelationError(result.error)) return false;
  return ensureOk(result, 'Could not reach your data.') === true;
}

/** Clears the parts on the server, all or none, with what can't exist without them. */
export async function resetData(parts: readonly ResetPart[] | 'everything', keepBalances: boolean): Promise<void> {
  ensureOk(await getSupabase().rpc('reset_data', { p_parts: parts === 'everything' ? ['everything'] : [...parts], p_keep_balances: keepBalances }), 'Could not reset.');
}

/** Every picture in the person's own folder, also one an interrupted upload left behind. */
export async function deletePictures(userId: string): Promise<void> {
  const bucket = getSupabase().storage.from(AVATAR_BUCKET);
  for (let round = 0; round < 20; round += 1) {
    const files = ensureOk(await bucket.list(userId, { limit: 100 }), 'Could not delete your picture.') ?? [];
    if (files.length === 0) return;
    ensureOk(await bucket.remove(files.map((file) => `${userId}/${file.name}`)), 'Could not delete your picture.');
  }
  throw new CloudError('Could not delete your picture.', 'unknown');
}

/** The person's data and their login. The database function only ever works on whoever is signed in. */
export async function deleteMyAccount(confirmation: string): Promise<void> {
  ensureOk(await getSupabase().rpc('delete_my_account', { p_confirmation: confirmation }), 'Could not delete your account.');
}
