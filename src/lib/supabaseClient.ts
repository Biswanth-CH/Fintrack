import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { SUPABASE_CONFIG } from './supabaseConfig';
import { trackedFetch } from './pendingWrites';
import { withTimeout } from './requestTimeout';
import { savedSessionUser, SESSION_KEY, sessionFetch } from './sessionFetch';

/** Private Storage bucket for profile pictures (created by the Phase 0 migration). */
export const AVATAR_BUCKET = 'fintrack-avatars';

let client: SupabaseClient | null = null;

/** A client that remembers nothing, to check a password without touching the login in use. */
export function throwawayClient(): SupabaseClient {
  if (!SUPABASE_CONFIG.ok) throw new Error('Supabase is not configured.');
  return createClient(SUPABASE_CONFIG.config.url, SUPABASE_CONFIG.config.publishableKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false, storageKey: 'fintrack-check' },
    global: { fetch: withTimeout(fetch) },
  });
}

/**
 * The single Supabase client of FinTrack. Only modules under `src/services/cloud` may import
 * this: components and hooks go through those services (enforced by `architecture.test.ts`).
 * FinTrack uses its own Supabase project and its own session key, so it can never share a
 * session with GymTrack even when both run on the same origin (e.g. localhost).
 */
export function getSupabase(): SupabaseClient {
  if (!SUPABASE_CONFIG.ok) throw new Error('Supabase is not configured.');
  if (!client) {
    client = createClient(SUPABASE_CONFIG.config.url, SUPABASE_CONFIG.config.publishableKey, {
      auth: {
        // PKCE puts the auth code in ?code=… so it never collides with the #/hash routes.
        flowType: 'pkce',
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
        storageKey: SESSION_KEY,
      },
      global: { fetch: sessionFetch(SUPABASE_CONFIG.config.publishableKey, savedSessionUser, withTimeout(trackedFetch)) },
    });
  }
  return client;
}
