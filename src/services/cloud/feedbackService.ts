import { getSupabase } from '../../lib/supabaseClient';
import { CloudError, ensureOk, isMissingRelationError } from './cloudErrors';

export const FEEDBACK_LENGTH = 2000;

export interface NewFeedback {
  id: string;
  /** 1 to 5 stars. */
  rating: number;
  message: string;
}

/** Saves a rating and a suggestion; the server then emails them. Nobody can read feedback through the app. */
export async function sendFeedback(input: NewFeedback): Promise<void> {
  const result = await getSupabase().rpc('submit_feedback', { p_id: input.id, p_rating: input.rating, p_message: input.message });
  // Refused rather than kept waiting: it would hold up every change made after it.
  if (result.error && isMissingRelationError(result.error)) throw new CloudError('Feedback isn’t switched on yet. Try again later.', 'validation');
  ensureOk(result, 'Could not send your feedback.');
}
