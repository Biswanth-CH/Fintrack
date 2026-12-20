import { useCallback, useSyncExternalStore } from 'react';

/**
 * Haptic feedback (reused from GymTrack) through the Vibration API on Android. iPhone Safari has no
 * Vibration API; on iOS 18+ a tap on a hidden native switch (`<input type=checkbox switch>`)
 * gives the system's light tick, so that is used there. iOS only allows it right after a
 * touch, so ticks during a long scroll may be skipped. Desktop browsers: silent no-op.
 * A per-device on/off switch (on by default) is stored in localStorage.
 */

export type HapticKind = 'tap' | 'success' | 'warning' | 'complete';

export const HAPTIC_PATTERNS: Record<HapticKind, number | number[]> = {
  tap: 8,
  success: [12, 40, 18],
  warning: [30, 50, 30],
  complete: [60, 80, 60, 80, 120],
};

const STORAGE_KEY = 'fintrack-haptics';
const listeners = new Set<() => void>();

function canVibrate(): boolean {
  return typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function';
}

function isIos(): boolean {
  if (typeof navigator === 'undefined') return false;
  return /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
}

export function hapticsSupported(): boolean {
  return canVibrate() || isIos();
}

let iosSwitch: HTMLLabelElement | null = null;

/** iOS 18+: toggling a native switch plays the system haptic tick. */
function iosTick(): void {
  if (typeof document === 'undefined' || !document.body) return;
  if (!iosSwitch || !iosSwitch.isConnected) {
    const label = document.createElement('label');
    label.setAttribute('aria-hidden', 'true');
    label.style.cssText = 'position:fixed;left:-9999px;top:0;width:1px;height:1px;overflow:hidden;opacity:0;pointer-events:none;';
    const input = document.createElement('input');
    input.type = 'checkbox';
    input.setAttribute('switch', '');
    input.tabIndex = -1;
    label.appendChild(input);
    document.body.appendChild(label);
    iosSwitch = label;
  }
  iosSwitch.click();
}

export function hapticsEnabled(): boolean {
  try {
    return window.localStorage.getItem(STORAGE_KEY) !== 'off';
  } catch {
    return true;
  }
}

export function setHapticsEnabled(enabled: boolean): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, enabled ? 'on' : 'off');
  } catch {
    // Not remembered in private mode.
  }
  listeners.forEach((listener) => listener());
}

/** Vibrates briefly when supported and enabled; never throws. */
export function haptic(kind: HapticKind = 'tap'): void {
  if (!hapticsSupported() || !hapticsEnabled()) return;
  try {
    if (canVibrate()) navigator.vibrate(HAPTIC_PATTERNS[kind]);
    else iosTick();
  } catch {
    // Some browsers throw when vibration is blocked (e.g. no user gesture yet).
  }
}

export function useHapticsPreference(): [boolean, (enabled: boolean) => void] {
  const subscribe = useCallback((listener: () => void) => {
    listeners.add(listener);
    return () => listeners.delete(listener);
  }, []);
  const enabled = useSyncExternalStore(subscribe, hapticsEnabled, () => true);
  return [enabled, setHapticsEnabled];
}
