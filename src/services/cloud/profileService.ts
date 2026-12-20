import { AVATAR_BUCKET, getSupabase } from '../../lib/supabaseClient';
import type { ThemePreference, UserProfile } from '../../types/finance';
import { isSupportedCurrency } from '../../utils/currencies';
import { isThemePreference } from '../../utils/theme';
import { CloudError, ensureOk, isMissingColumnError } from './cloudErrors';
import { asRow, int, str, strOrNull, type Row } from './rows';

const BASE_COLUMNS = 'id, full_name, avatar_path, base_currency, theme_preference, created_at, version';
const COLUMNS = `${BASE_COLUMNS}, accent_color`;
/** False once the server says accent_color is missing (Phase 9 migration not applied yet). */
let accentSupported = true;
const columns = () => (accentSupported ? COLUMNS : BASE_COLUMNS);

function normalizeAccent(value: string | null): string | null {
  return value && /^#[0-9A-F]{6}$/i.test(value) ? value.toUpperCase() : null;
}

/** Runs a profile query, retrying without accent_color if the column doesn't exist yet. */
async function withColumns<T>(query: (cols: string) => PromiseLike<{ data: T; error: unknown }>, fallback: string): Promise<T> {
  const first = await query(columns());
  if (first.error && accentSupported && isMissingColumnError(first.error)) {
    accentSupported = false;
    return ensureOk(await query(columns()), fallback);
  }
  return ensureOk(first, fallback);
}

function toProfile(row: Row, email: string): UserProfile {
  const theme = str(row, 'theme_preference');
  const currency = str(row, 'base_currency');
  return {
    id: str(row, 'id'),
    email,
    fullName: str(row, 'full_name'),
    avatarPath: strOrNull(row, 'avatar_path'),
    baseCurrency: isSupportedCurrency(currency) ? currency : 'INR',
    themePreference: isThemePreference(theme) ? theme : 'system',
    accentColor: normalizeAccent(strOrNull(row, 'accent_color')),
    joinedAt: str(row, 'created_at'),
    version: int(row, 'version'),
  };
}

/** The signed-in person's profile (RLS returns only their own row). */
export async function fetchProfile(userId: string, email: string): Promise<UserProfile> {
  const data = await withColumns((cols) => getSupabase().from('profiles').select(cols).eq('id', userId).single(), 'Could not load your profile.');
  return toProfile(asRow(data), email);
}

export interface ProfilePatch {
  fullName?: string;
  baseCurrency?: string;
  themePreference?: ThemePreference;
  /** #RRGGBB, or null to go back to the default green. */
  accentColor?: string | null;
}

export async function updateProfile(userId: string, email: string, patch: ProfilePatch): Promise<UserProfile> {
  const update: Record<string, string> = {};
  if (patch.fullName !== undefined) update.full_name = patch.fullName.trim().slice(0, 120);
  if (patch.baseCurrency !== undefined) update.base_currency = patch.baseCurrency;
  if (patch.themePreference !== undefined) update.theme_preference = patch.themePreference;
  const accent: Record<string, string | null> = patch.accentColor !== undefined && accentSupported ? { accent_color: normalizeAccent(patch.accentColor) } : {};
  if (Object.keys(update).length === 0 && Object.keys(accent).length === 0) return fetchProfile(userId, email);
  const data = await withColumns((cols) => getSupabase().from('profiles').update({ ...update, ...(cols === COLUMNS ? accent : {}) }).eq('id', userId).select(cols).single(), 'Could not save your profile.');
  return toProfile(asRow(data), email);
}

/**
 * Uploads a new profile picture into the person's own folder (`<user id>/…`, enforced by the
 * Storage policies), points the profile at it, then removes the previous file.
 */
export async function uploadAvatar(userId: string, email: string, image: Blob, previousPath: string | null): Promise<UserProfile> {
  const supabase = getSupabase();
  const extension = image.type === 'image/png' ? 'png' : image.type === 'image/jpeg' ? 'jpg' : 'webp';
  const path = `${userId}/avatar-${Date.now()}.${extension}`;
  ensureOk(await supabase.storage.from(AVATAR_BUCKET).upload(path, image, { contentType: image.type || 'image/webp', upsert: false }), 'Could not upload the picture.');
  let profile: UserProfile;
  try {
    const data = ensureOk(await supabase.from('profiles').update({ avatar_path: path }).eq('id', userId).select(columns()).single(), 'Could not save the picture.');
    profile = toProfile(asRow(data), email);
  } catch (error) {
    await supabase.storage.from(AVATAR_BUCKET).remove([path]);
    throw error;
  }
  if (previousPath && previousPath !== path) await supabase.storage.from(AVATAR_BUCKET).remove([previousPath]);
  return profile;
}

export async function removeAvatar(userId: string, email: string, previousPath: string | null): Promise<UserProfile> {
  const supabase = getSupabase();
  const data = ensureOk(await supabase.from('profiles').update({ avatar_path: null }).eq('id', userId).select(columns()).single(), 'Could not remove the picture.');
  if (previousPath) await supabase.storage.from(AVATAR_BUCKET).remove([previousPath]);
  return toProfile(asRow(data), email);
}

/** Short-lived link to the private picture (the bucket is not public). */
export async function avatarUrl(path: string): Promise<string> {
  const data = ensureOk(await getSupabase().storage.from(AVATAR_BUCKET).createSignedUrl(path, 60 * 60), 'Could not load the picture.');
  if (!data) throw new CloudError('Could not load the picture.', 'unknown');
  return data.signedUrl;
}
