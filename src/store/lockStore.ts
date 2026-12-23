import { useSyncExternalStore } from 'react';
import { pauseAfter, RELOCK_AFTER_MS, type LockTab } from '../domain/lock';
import { hashPin, newPin, readPinLock, writePinLock, type PinLock } from '../services/local/pinLock';

/** The PIN lock of the login in use, what has been unlocked this visit, and whether balances are shown. */
type Door = 'app' | LockTab;

export interface LockState {
  lock: PinLock | null;
  open: ReadonlySet<Door>;
  /** Balances shown for now although they are set to be hidden. */
  revealed: boolean;
  /** The app is in the background: covered, so the app switcher shows nothing. */
  covered: boolean;
}

const CLOSED: ReadonlySet<Door> = new Set();
let userId: string | null = null;
let state: LockState = { lock: null, open: CLOSED, revealed: false, covered: false };
const listeners = new Set<() => void>();

function set(patch: Partial<LockState>): void {
  state = { ...state, ...patch };
  listeners.forEach((listener) => listener());
}

/** Reads a login's lock. Runs before its first screen is drawn, so nothing shows for a moment first. */
export function loadLock(nextUserId: string): void {
  if (nextUserId === userId) return;
  userId = nextUserId;
  state = { lock: readPinLock(nextUserId), open: CLOSED, revealed: false, covered: false };
}

export function useLock(): LockState {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => state,
  );
}

function save(lock: PinLock | null): void {
  if (!userId) return;
  writePinLock(userId, lock);
  set({ lock });
}

/** Null when the PIN is right, else what to tell the person. */
export async function tryPin(pin: string): Promise<string | null> {
  const { lock } = state;
  if (!lock) return null;
  const wait = Math.ceil((lock.waitUntil - Date.now()) / 1000);
  if (wait > 0) return `Too many tries. Wait ${wait} seconds.`;
  if ((await hashPin(pin, lock.salt)) === lock.hash) {
    if (lock.wrongTries > 0) save({ ...lock, wrongTries: 0, waitUntil: 0 });
    return null;
  }
  const wrongTries = lock.wrongTries + 1;
  const pause = pauseAfter(wrongTries);
  save({ ...lock, wrongTries, waitUntil: pause ? Date.now() + pause : 0 });
  return pause ? `Too many tries. Wait ${pause / 1000} seconds.` : 'Wrong PIN. Try again.';
}

export function openDoor(door: Door): void {
  set({ open: new Set([...state.open, door]) });
}

export function setRevealed(revealed: boolean): void {
  set({ revealed });
}

/** Sets or changes the PIN. A new lock starts with the whole app, or with what was asked for. */
export async function setPin(pin: string, first: Partial<Pick<PinLock, 'app' | 'tabs'>> = {}): Promise<void> {
  const secret = await newPin(pin);
  save({ app: true, tabs: [], ...first, ...(state.lock ? { app: state.lock.app, tabs: state.lock.tabs } : {}), ...secret });
  // Whoever just chose the PIN is not asked for it straight away.
  set({ open: new Set<Door>(['app', 'home', 'analytics', 'transactions', 'profile']) });
}

export function changeLock(patch: Partial<Pick<PinLock, 'app' | 'tabs'>>): void {
  if (state.lock) save({ ...state.lock, ...patch });
}

export function removePin(): void {
  save(null);
}

if (typeof document !== 'undefined') {
  let hiddenAt = 0;
  document.addEventListener('visibilitychange', () => {
    if (!state.lock) return;
    if (document.visibilityState === 'hidden') {
      hiddenAt = Date.now();
      if (state.lock.app) set({ covered: true });
    } else if (hiddenAt && Date.now() - hiddenAt > RELOCK_AFTER_MS) set({ open: CLOSED, revealed: false, covered: false });
    else set({ covered: false });
  });
}
