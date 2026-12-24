import { useSyncExternalStore } from 'react';
import { changedPreferences, DEFAULT_UI_PREFERENCES, mergePreferences, type PreferenceKey, type UiPreferences } from '../domain/uiPreferences';
import { fetchPreferences, savePreferences } from '../services/cloud/preferencesService';
import { forgetUiPreferences, readUiPreferences, readUnsavedKeys, writeUiPreferences, writeUnsavedKeys } from '../services/local/uiPreferences';

/**
 * The signed-in person's screen preferences. A change shows at once and is kept on this device;
 * it is then saved to their account, so their other devices get it. Settings not saved yet
 * (offline) are remembered and win over the server's copy until they are.
 */
let userId: string | null = null;
let state: UiPreferences = DEFAULT_UI_PREFERENCES;
let unsaved = new Set<PreferenceKey>();
/** Unknown until the server answered once; false while the Phase 10 migration has not run. */
let supported: boolean | null = null;
let timer: ReturnType<typeof setTimeout> | null = null;
let chain: Promise<void> = Promise.resolve();
const listeners = new Set<() => void>();
const SAVE_DELAY_MS = 800;

function emit(next: UiPreferences): void {
  state = next;
  for (const listener of listeners) listener();
}

function setUnsaved(next: Set<PreferenceKey>): void {
  unsaved = next;
  if (userId) writeUnsavedKeys(userId, [...next]);
}

export function loadUiPreferences(nextUserId: string | null): void {
  if (timer !== null) clearTimeout(timer);
  timer = null;
  userId = nextUserId;
  supported = null;
  unsaved = new Set(nextUserId ? readUnsavedKeys(nextUserId) : []);
  emit(nextUserId ? readUiPreferences(nextUserId) : DEFAULT_UI_PREFERENCES);
}

export function updateUiPreferences(change: (current: UiPreferences) => Partial<UiPreferences>): void {
  if (!userId) return;
  const next = { ...state, ...change(state) };
  const changed = changedPreferences(state, next);
  if (changed.length === 0) return;
  writeUiPreferences(userId, next);
  if (supported !== false) setUnsaved(new Set([...unsaved, ...changed]));
  emit(next);
  if (supported === false) return;
  if (timer !== null) clearTimeout(timer);
  timer = setTimeout(() => void syncUiPreferences({ pull: supported !== true }), SAVE_DELAY_MS);
}

async function save(forUser: string): Promise<void> {
  if (unsaved.size === 0) return;
  const sent = state;
  const keys = [...unsaved];
  await savePreferences(Object.fromEntries(keys.map((key) => [key, sent[key]])));
  // Anything changed again while this was on its way still has to be saved.
  if (userId === forUser) setUnsaved(new Set([...unsaved].filter((key) => !keys.includes(key) || state[key] !== sent[key])));
}

async function run(forUser: string, pull: boolean): Promise<void> {
  // Asked once per visit: without the table there is nothing to exchange.
  if (userId !== forUser || supported === false) return;
  if (pull) {
    const remote = await fetchPreferences(forUser);
    if (userId !== forUser) return;
    supported = remote.supported;
    emit(state); // now known, see usePreferencesKnown
    if (!remote.supported) {
      setUnsaved(new Set());
      return;
    }
    if (remote.value === null) {
      // First time: what this device already has becomes the saved copy.
      setUnsaved(new Set([...unsaved, ...changedPreferences(DEFAULT_UI_PREFERENCES, state)]));
    } else {
      const merged = mergePreferences(state, remote.value, [...unsaved]);
      if (changedPreferences(state, merged).length > 0) {
        writeUiPreferences(forUser, merged);
        emit(merged);
      }
    }
  }
  if (supported) await save(forUser);
}

/** Exchanges preferences with the server, one exchange at a time. Failing is fine: the next one retries. */
export function syncUiPreferences({ pull = true } = {}): Promise<void> {
  const forUser = userId;
  if (!forUser) return Promise.resolve();
  chain = chain.then(() => run(forUser, pull)).catch(() => undefined);
  return chain;
}

/** Log out: removes this device's copy once everything is saved to the account. */
export async function forgetSavedUiPreferences(forUser: string): Promise<void> {
  if (unsaved.size > 0) await syncUiPreferences({ pull: supported !== true });
  // Without the server table this device holds the only copy, so it stays for the next sign-in.
  if (supported && unsaved.size === 0) forgetUiPreferences(forUser);
}

/** Whether the settings from the person's other devices have arrived, so a choice made there is respected. */
export function usePreferencesKnown(): boolean {
  return useUiPreferences(() => supported !== null);
}

export const getUiPreferences = (): UiPreferences => state;

export function subscribeUiPreferences(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** Selectors must return stored values (not new arrays/objects), as with useFinance. */
export function useUiPreferences<T>(selector: (value: UiPreferences) => T): T {
  return useSyncExternalStore(
    subscribeUiPreferences,
    () => selector(state),
  );
}
