import { savedSessionUser, SESSION_KEY } from './sessionFetch';

/**
 * Several FinTrack logins on one device, one in use at a time. The one in use keeps its session where
 * supabase-js expects it; the others are parked here, untouched, until the person switches to them.
 * Everything else on the device (offline copy, unsynced changes, preferences, PIN) is already stored
 * under the login's own id, and a switch restarts the app, so nothing of one login reaches another.
 */
export interface SavedLogin {
  id: string;
  email: string;
  name: string;
  /** A small copy of the profile picture (data URL): the real one is private to its own login. */
  photo?: string;
  /** The parked session. Null for the login in use, and for one that has to sign in again. */
  session: string | null;
}

const KEY = 'fintrack-logins';

function text(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

export function parseLogins(raw: string | null): SavedLogin[] {
  try {
    const saved: unknown = JSON.parse(raw ?? '[]');
    if (!Array.isArray(saved)) return [];
    return saved.flatMap((item: unknown) => {
      const source = (typeof item === 'object' && item !== null ? item : {}) as Partial<Record<keyof SavedLogin, unknown>>;
      return text(source.id) && text(source.email) ? [{ id: text(source.id), email: text(source.email), name: text(source.name), ...(text(source.photo).startsWith('data:image/') ? { photo: text(source.photo) } : {}), session: text(source.session) || null }] : [];
    });
  } catch {
    return [];
  }
}

/** Adds or updates one login, keeping the order. */
export function withLogin(list: readonly SavedLogin[], login: SavedLogin): SavedLogin[] {
  return list.some((each) => each.id === login.id) ? list.map((each) => (each.id === login.id ? { ...each, ...login, name: login.name || each.name } : each)) : [...list, login];
}

export function readLogins(): SavedLogin[] {
  try {
    return parseLogins(window.localStorage.getItem(KEY));
  } catch {
    return [];
  }
}

function write(list: readonly SavedLogin[]): void {
  window.localStorage.setItem(KEY, JSON.stringify(list));
}

/** The login in use, by the name shown in the list. */
export function rememberLogin(login: Omit<SavedLogin, 'session' | 'photo'>): void {
  try {
    write(withLogin(readLogins(), { ...login, session: null }));
  } catch {
    // Storage full or blocked: switching is not offered, everything else works.
  }
}

/** Keeps the picture beside the login in use; null once it has none. */
export function rememberPhoto(id: string, photo: string | null): void {
  try {
    write(readLogins().map((login) => (login.id === id ? { ...login, photo: photo ?? undefined } : login)));
  } catch {
    // No room for it: initials show instead.
  }
}

export function forgetLogin(id: string): void {
  try {
    write(readLogins().filter((login) => login.id !== id));
  } catch {
    // Nothing was stored.
  }
}

/** Puts the session in use aside. The session itself stays signed in. */
export function parkCurrentLogin(): void {
  const user = savedSessionUser();
  const session = window.localStorage.getItem(SESSION_KEY);
  if (user && session) write(withLogin(readLogins(), { id: user.id, email: user.email, name: '', session }));
}

/** Makes a parked login the one in use, or with null, leaves room to sign in to another. */
export function openLogin(id: string | null): boolean {
  const target = id === null ? null : readLogins().find((login) => login.id === id);
  if (id !== null && !target?.session) return false;
  parkCurrentLogin();
  if (target?.session) window.localStorage.setItem(SESSION_KEY, target.session);
  else window.localStorage.removeItem(SESSION_KEY);
  if (target) write(withLogin(readLogins(), { ...target, session: null }));
  return true;
}
