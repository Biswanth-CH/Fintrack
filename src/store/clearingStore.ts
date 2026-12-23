import { useSyncExternalStore } from 'react';
import { errorMessage } from '../services/cloud/cloudErrors';
import { clearNotifications } from './financeStore';
import { dismissToast, showToast } from './toastStore';

/**
 * "Clear all" for notifications. The list and the badge are empty at once, but nothing is deleted until the
 * time to undo is over or the app is left, so Undo never has to bring anything back from the server.
 */
const UNDO_MS = 5000;

let until: string | null = null;
let timer: number | undefined;
const listeners = new Set<() => void>();

function set(next: string | null): void {
  until = next;
  listeners.forEach((listener) => listener());
}

const onLeave = () => {
  if (document.visibilityState === 'hidden') void finish();
};

function stop(): void {
  window.clearTimeout(timer);
  document.removeEventListener('visibilitychange', onLeave);
}

async function finish(): Promise<void> {
  const cutoff = until;
  stop();
  if (cutoff === null) return;
  dismissToast('Undo');
  try {
    await clearNotifications(cutoff);
  } catch (error) {
    showToast(errorMessage(error), 'error');
  }
  if (until === cutoff) set(null);
}

/** Hides everything up to `newest` and offers to undo it. */
export function clearAllNotifications(newest: string): void {
  stop();
  set(newest);
  document.addEventListener('visibilitychange', onLeave);
  timer = window.setTimeout(() => void finish(), UNDO_MS);
  showToast('Notifications cleared', 'success', {
    label: 'Undo',
    lasts: UNDO_MS,
    onPress: () => {
      stop();
      set(null);
    },
  });
}

/** Everything up to this moment is hidden for now. */
export function useClearedUntil(): string | null {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => until,
  );
}
