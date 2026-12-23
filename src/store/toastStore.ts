import { useSyncExternalStore } from 'react';
import type { ToastAction, ToastMessage, ToastTone } from '../hooks/useToast';

/** One app-wide toast, so a page can confirm an action even after navigating away. */
let current: ToastMessage | null = null;
let timer: number | undefined;
const listeners = new Set<() => void>();

function emit() {
  for (const listener of listeners) listener();
}

export function showToast(message: string, tone: ToastTone = 'success', action?: ToastAction, person?: ToastMessage['person']): void {
  window.clearTimeout(timer);
  current = { id: Date.now(), message, tone, action, person };
  emit();
  timer = window.setTimeout(() => {
    current = null;
    emit();
  }, action?.lasts ?? (tone === 'error' ? 4200 : 2600));
}

/** Takes the message away early, if it is still the one with this action. */
export function dismissToast(actionLabel: string): void {
  if (current?.action?.label !== actionLabel) return;
  window.clearTimeout(timer);
  current = null;
  emit();
}

export function useAppToast(): ToastMessage | null {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => current,
  );
}
