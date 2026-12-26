/**
 * Turns Supabase / network failures into clear, user-facing messages.
 * Cloud updates are never silently ignored: callers surface these messages.
 */

export type CloudErrorKind = 'network' | 'auth' | 'conflict' | 'permission' | 'validation' | 'unknown';

export class CloudError extends Error {
  readonly kind: CloudErrorKind;
  readonly code?: string;

  constructor(message: string, kind: CloudErrorKind, code?: string) {
    super(message);
    this.name = 'CloudError';
    this.kind = kind;
    this.code = code;
  }
}

/** Said when a feature needs a migration that has not been run yet. */
export const NEEDS_UPDATE = 'This needs the latest database update.';

interface ErrorLike {
  message?: unknown;
  code?: unknown;
  status?: unknown;
}

export function toCloudError(error: unknown, fallback = 'Something went wrong while syncing.'): CloudError {
  if (error instanceof CloudError) return error;
  const like = (typeof error === 'object' && error !== null ? error : {}) as ErrorLike;
  // The database's own wording, without its stiff punctuation.
  const message = (typeof like.message === 'string' ? like.message : '').replace(/(\d)–(\d)/g, '$1 to $2').replace(/\s+[—–]\s+/g, ', ');
  const code = typeof like.code === 'string' ? like.code : undefined;
  const status = typeof like.status === 'number' ? like.status : undefined;

  if (/failed to fetch|networkerror|network request failed|load failed|fetch failed/i.test(message) || (typeof navigator !== 'undefined' && navigator.onLine === false)) {
    return new CloudError('Can’t reach FinTrack. Check your internet and try again.', 'network', code);
  }
  // Codes raised on purpose by FinTrack's database functions; their messages are written for people.
  if (code === '22023') return new CloudError(message || 'Some values were rejected.', 'validation', code);
  if (code === 'P0002') return new CloudError(message || 'That item no longer exists.', 'validation', code);
  if (code === '40001') return new CloudError(message || 'This was changed elsewhere. Refresh and try again.', 'conflict', code);
  if (code === '28000') return new CloudError('Your session has expired. Please sign in again.', 'auth', code);
  if (code === '23505') return new CloudError('That already exists.', 'conflict', code);
  if (code === 'PGRST301' || status === 401 || /jwt|session.*expired|refresh token/i.test(message)) {
    return new CloudError('Your session has expired. Please sign in again.', 'auth', code);
  }
  if (code === '42501' || status === 403 || /row-level security|permission denied/i.test(message)) {
    return new CloudError('You don’t have access to that data.', 'permission', code);
  }
  if (code === '23514' || code === '22P02' || code === '23502') {
    return new CloudError('Some values were not accepted. Check them and try again.', 'validation', code);
  }
  return new CloudError(message ? `${fallback} (${message})` : fallback, 'unknown', code);
}

/** PostgREST could not find a column (e.g. a newer migration has not been applied yet). */
export function isMissingColumnError(error: unknown): boolean {
  const like = (typeof error === 'object' && error !== null ? error : {}) as ErrorLike;
  const code = typeof like.code === 'string' ? like.code : '';
  // The database's own wording, without its stiff punctuation.
  const message = (typeof like.message === 'string' ? like.message : '').replace(/(\d)–(\d)/g, '$1 to $2').replace(/\s+[—–]\s+/g, ', ');
  return code === 'PGRST204' || code === '42703' || /could not find the .* column|column .* does not exist/i.test(message);
}

/** The table or function does not exist (a newer migration has not been applied yet). */
export function isMissingRelationError(error: unknown): boolean {
  const code = typeof error === 'object' && error !== null ? (error as ErrorLike).code : undefined;
  return code === 'PGRST205' || code === 'PGRST202' || code === '42P01' || code === '42883';
}

/** Throws a CloudError when a Supabase response contains an error. */
export function ensureOk<T>(result: { data: T; error: unknown }, fallback: string): T {
  if (result.error) throw toCloudError(result.error, fallback);
  return result.data;
}

export function errorMessage(error: unknown, fallback = 'Something went wrong.'): string {
  return error instanceof Error && error.message ? error.message : fallback;
}

/**
 * Whether an operation may be retried later (offline queue, Phase 8): network failures yes;
 * auth needs a new sign-in first; permission / validation / conflict errors never fix themselves.
 */
export function isRetryable(error: CloudError): boolean {
  return error.kind === 'network' || error.kind === 'unknown';
}
