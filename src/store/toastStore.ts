import { useSyncExternalStore } from 'react';
import type { ToastMessage, ToastTone } from '../hooks/useToast';

/** One app-wide toast, so a page can confirm an action even after navigating away. */
let current: ToastMessage | null = null;
let timer: number | undefined;
const listeners = new Set<() => void>();

function emit() {
  for (const listener of listeners) listener();
}

export function showToast(message: string, tone: ToastTone = 'success'): void {
  window.clearTimeout(timer);
  current = { id: Date.now(), message, tone };
  emit();
  timer = window.setTimeout(() => {
    current = null;
    emit();
  }, tone === 'error' ? 4200 : 2600);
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
