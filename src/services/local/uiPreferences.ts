import { DEFAULT_UI_PREFERENCES, normalizeUiPreferences, PREFERENCE_KEYS, type PreferenceKey, type UiPreferences } from '../../domain/uiPreferences';

/** Screen preferences saved on this device, one entry per signed-in person. */
const keyFor = (userId: string) => `fintrack-ui:${userId}`;
const unsavedKeyFor = (userId: string) => `fintrack-ui-unsaved:${userId}`;

export function readUiPreferences(userId: string): UiPreferences {
  try {
    const raw = window.localStorage.getItem(keyFor(userId));
    return raw ? normalizeUiPreferences(JSON.parse(raw)) : DEFAULT_UI_PREFERENCES;
  } catch {
    return DEFAULT_UI_PREFERENCES;
  }
}

export function writeUiPreferences(userId: string, value: UiPreferences): void {
  try {
    window.localStorage.setItem(keyFor(userId), JSON.stringify(value));
  } catch {
    // Storage blocked or full: the choice still applies until the app is closed.
  }
}

/** Settings changed on this device that the person's account does not have yet. */
export function readUnsavedKeys(userId: string): PreferenceKey[] {
  try {
    const saved: unknown = JSON.parse(window.localStorage.getItem(unsavedKeyFor(userId)) ?? '[]');
    return Array.isArray(saved) ? PREFERENCE_KEYS.filter((key) => saved.includes(key)) : [];
  } catch {
    return [];
  }
}

export function writeUnsavedKeys(userId: string, keys: readonly PreferenceKey[]): void {
  try {
    if (keys.length === 0) window.localStorage.removeItem(unsavedKeyFor(userId));
    else window.localStorage.setItem(unsavedKeyFor(userId), JSON.stringify(keys));
  } catch {
    // Kept in memory until the app is closed.
  }
}

export function forgetUiPreferences(userId: string): void {
  try {
    window.localStorage.removeItem(unsavedKeyFor(userId));
    window.localStorage.removeItem(keyFor(userId));
  } catch {
    // Nothing was stored.
  }
}
