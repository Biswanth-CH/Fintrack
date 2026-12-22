import type { UserIdentity } from '@supabase/supabase-js';
import { getSupabase } from '../../lib/supabaseClient';
import { getAppUrl, SUPABASE_CONFIG } from '../../lib/supabaseConfig';
import { CloudError, toCloudError } from './cloudErrors';

/**
 * Google sign-in through Supabase Auth, next to email and password.
 *  - Signing in with a Google address that already has a (confirmed) FinTrack account opens that
 *    account: Supabase links identities with the same verified email itself.
 *  - A different Google address is connected on purpose from Profile, while signed in, so the
 *    account and all its data stay the same and no second account appears.
 * FinTrack never sees the Google password and asks only for name and email.
 */

export type GoogleAction = 'sign-in' | 'link';

const PENDING_KEY = 'fintrack-google-pending';

function setPending(action: GoogleAction | null): void {
  try {
    if (action) window.sessionStorage.setItem(PENDING_KEY, action);
    else window.sessionStorage.removeItem(PENDING_KEY);
  } catch {
    // Storage blocked: only the messages after returning are less specific.
  }
}

/** What this tab went to Google for, read once when the app loads. */
export function takePendingGoogleAction(): GoogleAction | null {
  try {
    const value = window.sessionStorage.getItem(PENDING_KEY);
    setPending(null);
    return value === 'sign-in' || value === 'link' ? value : null;
  } catch {
    return null;
  }
}

/** Plain words for what Google or Supabase reported (pure; unit-tested). */
export function googleErrorMessage(code: string | null, description: string | null, action: GoogleAction): string {
  const text = `${code ?? ''} ${description ?? ''}`;
  if (/identity_already_exists|already linked/i.test(text)) return 'That Google account already belongs to another FinTrack account, so it was not connected. Nothing was changed.';
  if (/access_denied/i.test(text)) return action === 'link' ? 'Google was not connected because access was cancelled. Nothing was changed.' : 'Google sign-in was cancelled. Try again, or use your email and password.';
  if (/manual_linking_disabled/i.test(text)) return 'Connecting Google is not switched on for this FinTrack yet.';
  if (/provider_disabled|provider_not_supported|provider is not enabled/i.test(text)) return 'Google sign-in is not switched on for this FinTrack yet.';
  if (/provider_email_needs_verification|email_not_confirmed/i.test(text)) return 'Confirm your email first: check your inbox for the link, then try Google again.';
  if (/email_exists|user_already_exists|multiple accounts/i.test(text)) return 'This email already has a FinTrack account. Sign in with your password, then connect Google in Profile.';
  if (/signup_disabled/i.test(text)) return 'New accounts are closed. If you have an account, sign in with your password and connect Google in Profile.';
  if (/user_banned/i.test(text)) return 'This account can’t sign in right now.';
  if (/bad_oauth|flow_state|expired|invalid/i.test(text)) return 'Google sign-in took too long or was already used. Please try again.';
  return action === 'link' ? 'Google could not be connected. Please try again.' : 'Google sign-in did not work. Try again, or use your email and password.';
}

function googleError(error: unknown, action: GoogleAction): CloudError {
  const known = toCloudError(error);
  if (known.kind === 'network') return known;
  const like = error as { code?: unknown; message?: unknown };
  return new CloudError(googleErrorMessage(typeof like.code === 'string' ? like.code : null, typeof like.message === 'string' ? like.message : null, action), 'auth');
}

let enabled: Promise<boolean> | null = null;

/** Whether Google is switched on in Supabase. The button stays hidden until then (it could only fail). */
export function isGoogleEnabled(): Promise<boolean> {
  if (!SUPABASE_CONFIG.ok) return Promise.resolve(false);
  const { url, publishableKey } = SUPABASE_CONFIG.config;
  enabled ??= fetch(`${url}/auth/v1/settings`, { headers: { apikey: publishableKey } })
    .then((response) => {
      if (!response.ok) throw new Error(String(response.status));
      return response.json() as Promise<{ external?: { google?: unknown } }>;
    })
    .then((settings) => settings.external?.google === true)
    .catch(() => {
      enabled = null; // offline: ask again next time
      return false;
    });
  return enabled;
}

const options = () => ({ redirectTo: getAppUrl(), queryParams: { prompt: 'select_account' } });

/** Leaves the app for Google; the session arrives when Google sends the person back. */
export async function signInWithGoogle(): Promise<void> {
  setPending('sign-in');
  const { error } = await getSupabase().auth.signInWithOAuth({ provider: 'google', options: options() });
  if (!error) return;
  setPending(null);
  throw googleError(error, 'sign-in');
}

/** Connects a Google account to the signed-in account (same user, same data). */
export async function linkGoogle(): Promise<void> {
  setPending('link');
  const { error } = await getSupabase().auth.linkIdentity({ provider: 'google', options: options() });
  if (!error) return;
  setPending(null);
  throw googleError(error, 'link');
}

export interface SignInMethods {
  google: { email: string | null; identity: UserIdentity } | null;
  /** Another way in exists, so Google may be disconnected. */
  canUnlink: boolean;
}

export async function getSignInMethods(): Promise<SignInMethods> {
  const { data, error } = await getSupabase().auth.getUserIdentities();
  if (error) throw toCloudError(error, 'Could not load your sign-in methods.');
  const identity = data.identities.find((item) => item.provider === 'google') ?? null;
  const email: unknown = identity?.identity_data?.email;
  return { google: identity ? { identity, email: typeof email === 'string' ? email : null } : null, canUnlink: data.identities.length > 1 };
}

/** Supabase refuses to remove the only way in; so does the screen. */
export async function unlinkGoogle(identity: UserIdentity): Promise<void> {
  const { error } = await getSupabase().auth.unlinkIdentity(identity);
  if (!error) return;
  if (error.code === 'single_identity_not_deletable') throw new CloudError('Google is your only way to sign in, so it stays connected.', 'validation');
  if (error.code === 'email_conflict_identity_not_deletable') throw new CloudError('Google can’t be disconnected because another account uses the remaining email.', 'validation');
  throw toCloudError(error, 'Could not disconnect Google.');
}
