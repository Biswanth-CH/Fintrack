import { LOCK_TABS, type LockTab } from '../../domain/lock';

/**
 * A login's PIN on this device: a salted, slow hash of it, never the PIN itself. It keeps someone
 * holding the unlocked phone out of the screens; it does not encrypt the data stored underneath.
 */
export interface PinLock {
  salt: string;
  hash: string;
  /** Ask when the app opens. */
  app: boolean;
  tabs: LockTab[];
  /** Kept with the PIN, so reloading the page doesn't start the count again. */
  wrongTries: number;
  waitUntil: number;
}

const keyFor = (userId: string) => `fintrack-lock:${userId}`;
const ROUNDS = 150_000;

const toText = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes));
const fromText = (text: string) => Uint8Array.from(atob(text), (char) => char.charCodeAt(0));

export async function hashPin(pin: string, salt: string): Promise<string> {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(pin), 'PBKDF2', false, ['deriveBits']);
  return toText(new Uint8Array(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: fromText(salt), iterations: ROUNDS }, key, 256)));
}

export async function newPin(pin: string): Promise<Pick<PinLock, 'salt' | 'hash' | 'wrongTries' | 'waitUntil'>> {
  const salt = toText(crypto.getRandomValues(new Uint8Array(16)));
  return { salt, hash: await hashPin(pin, salt), wrongTries: 0, waitUntil: 0 };
}

export function readPinLock(userId: string): PinLock | null {
  try {
    const saved = JSON.parse(window.localStorage.getItem(keyFor(userId)) ?? 'null') as Partial<PinLock> | null;
    if (typeof saved?.salt !== 'string' || typeof saved.hash !== 'string') return null;
    return {
      salt: saved.salt,
      hash: saved.hash,
      app: saved.app === true,
      tabs: LOCK_TABS.filter((tab) => Array.isArray(saved.tabs) && saved.tabs.includes(tab)),
      wrongTries: Number(saved.wrongTries) || 0,
      waitUntil: Number(saved.waitUntil) || 0,
    };
  } catch {
    return null;
  }
}

/** Throws when the browser can't store it: a lock that silently isn't there would be worse. */
export function writePinLock(userId: string, lock: PinLock | null): void {
  if (lock) window.localStorage.setItem(keyFor(userId), JSON.stringify(lock));
  else window.localStorage.removeItem(keyFor(userId));
}
