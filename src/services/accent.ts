import { useSyncExternalStore } from 'react';
import { accentStylesheet, normalizeHexColor } from '../utils/themeColor';

/**
 * Applies the custom accent colour (Phase 9) to the whole app by overriding the brand tokens in a
 * small <style> element, for dark and light mode at once. The derived stylesheet is also kept in
 * localStorage so index.html can apply it before the first paint (no green flash on reload).
 * The profile's accent_color follows the person to other devices.
 */

/** Read by the inline script in index.html too — keep the keys in sync. */
export const ACCENT_STORAGE_KEY = 'fintrack-accent';
export const ACCENT_CSS_STORAGE_KEY = 'fintrack-accent-css';
const STYLE_ID = 'fintrack-accent';

const listeners = new Set<() => void>();
let accent: string | null = readStoredAccent();

function readStoredAccent(): string | null {
  try {
    return typeof window === 'undefined' ? null : normalizeHexColor(window.localStorage.getItem(ACCENT_STORAGE_KEY));
  } catch {
    return null;
  }
}

function applyStylesheet(css: string): void {
  if (typeof document === 'undefined') return;
  let style = document.getElementById(STYLE_ID);
  if (!css) {
    style?.remove();
    return;
  }
  if (!style) {
    style = document.createElement('style');
    style.id = STYLE_ID;
    document.head.appendChild(style);
  }
  if (style.textContent !== css) style.textContent = css;
}

/** Sets (or with null, clears) the accent on this device. */
export function setAccentColor(value: string | null): void {
  const next = normalizeHexColor(value);
  const css = accentStylesheet(next);
  applyStylesheet(css);
  try {
    if (next) {
      window.localStorage.setItem(ACCENT_STORAGE_KEY, next);
      window.localStorage.setItem(ACCENT_CSS_STORAGE_KEY, css);
    } else {
      window.localStorage.removeItem(ACCENT_STORAGE_KEY);
      window.localStorage.removeItem(ACCENT_CSS_STORAGE_KEY);
    }
  } catch {
    // Storage blocked: the colour still applies for this session.
  }
  if (next !== accent) {
    accent = next;
    listeners.forEach((listener) => listener());
  }
}

export function useAccentColor(): string | null {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => accent,
    () => accent,
  );
}

if (typeof window !== 'undefined') {
  const css = accentStylesheet(accent);
  applyStylesheet(css);
  try {
    // What an older version of the app derived would show for a moment at every start.
    if (css && window.localStorage.getItem(ACCENT_CSS_STORAGE_KEY) !== css) window.localStorage.setItem(ACCENT_CSS_STORAGE_KEY, css);
  } catch {
    // Storage blocked: nothing is kept, so nothing is out of date.
  }
  // Another tab changed the accent.
  window.addEventListener('storage', (event) => {
    if (event.key === ACCENT_STORAGE_KEY) setAccentColor(readStoredAccent());
  });
}
