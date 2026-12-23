import { trackedFetch } from './pendingWrites';

/**
 * Keeps a saved sign-in alive through bad connections. supabase-js drops the session for good when
 * renewing it fails with anything but a network error, so a busy server (429), a server error or a
 * Wi-Fi login page would log the person out. Only the sign-in server clearly refusing the saved
 * session may do that; everything else is reported as "couldn't connect" and tried again.
 */

export const SESSION_KEY = 'fintrack-auth';

const unreachable = () => new TypeError('Failed to fetch');

export interface SavedUser {
  id: string;
  email: string;
  createdAt: string;
}

/** Whose session is saved on this device, even when it can't be renewed right now. */
export function savedSessionUser(): SavedUser | null {
  try {
    const saved = JSON.parse(window.localStorage.getItem(SESSION_KEY) ?? 'null') as { refresh_token?: unknown; user?: { id?: unknown; email?: unknown; created_at?: unknown } } | null;
    const user = saved?.user;
    if (!saved?.refresh_token || typeof user?.id !== 'string') return null;
    return { id: user.id, email: typeof user.email === 'string' ? user.email : '', createdAt: typeof user.created_at === 'string' ? user.created_at : '' };
  } catch {
    return null;
  }
}

let boundUser: string | null = null;

/** The login this page belongs to. Requests carrying another login's token (switched in another tab) are held back. */
export function bindRequests(userId: string | null): void {
  boundUser = userId;
}

/** Whose access token it is, or null when that can't be read. */
function tokenUser(bearer: string): string | null {
  try {
    const body = bearer.split('.')[1] ?? '';
    const claims = JSON.parse(atob(body.replace(/-/g, '+').replace(/_/g, '/'))) as { sub?: unknown };
    return typeof claims.sub === 'string' ? claims.sub : null;
  } catch {
    return null;
  }
}

/** The sign-in server read the request and said no, in its own words. */
export async function isRefusal(response: Response): Promise<boolean> {
  if (![400, 401, 403].includes(response.status)) return false;
  try {
    const body = (await response.clone().json()) as Record<string, unknown> | null;
    return typeof body === 'object' && body !== null && ['code', 'error_code', 'error'].some((key) => key in body);
  } catch {
    return false;
  }
}

/** `fetch` for the Supabase client. */
export function sessionFetch(publishableKey: string, savedUser: () => unknown = savedSessionUser, request: typeof fetch = trackedFetch): typeof fetch {
  return async (input, init) => {
    const url = input instanceof Request ? input.url : String(input);
    if (/\/auth\/v1\/token\?.*grant_type=refresh_token/.test(url)) {
      const response = await request(input, init);
      if (!response.ok && !(await isRefusal(response))) throw unreachable();
      return response;
    }
    if (/\/(rest|storage)\/v1\//.test(url)) {
      // Signed in, but the session couldn't be renewed yet: asking as a stranger would only be refused.
      const bearer = new Headers(init?.headers ?? (input instanceof Request ? input.headers : undefined)).get('authorization');
      if ((!bearer || bearer === `Bearer ${publishableKey}`) && savedUser()) throw unreachable();
      const owner = bearer && boundUser ? tokenUser(bearer) : null;
      if (owner && owner !== boundUser) throw unreachable();
    }
    return request(input, init);
  };
}
