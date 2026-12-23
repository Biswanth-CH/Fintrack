import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { nextLogin, openLogin, parkCurrentLogin, readLogins, rememberLogin, rememberPhoto } from './logins';
import { SESSION_KEY } from './sessionFetch';

const session = (id: string) => JSON.stringify({ access_token: 'a', refresh_token: `r-${id}`, user: { id, email: `${id}@example.test` } });

describe('several logins on one device', () => {
  const store = new Map<string, string>();
  beforeEach(() => {
    store.clear();
    vi.stubGlobal('window', { localStorage: { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) } });
  });
  afterEach(() => vi.unstubAllGlobals());

  it('parks one login while another signs in, and switches back without losing either session', () => {
    store.set(SESSION_KEY, session('asha'));
    rememberLogin({ id: 'asha', email: 'asha@example.test', name: 'Asha' });
    expect(openLogin(null)).toBe(true);
    expect(store.has(SESSION_KEY)).toBe(false);

    store.set(SESSION_KEY, session('ravi'));
    rememberLogin({ id: 'ravi', email: 'ravi@example.test', name: 'Ravi' });
    expect(openLogin('asha')).toBe(true);
    expect(store.get(SESSION_KEY)).toBe(session('asha'));
    expect(readLogins()).toEqual([
      { id: 'asha', email: 'asha@example.test', name: 'Asha', session: null },
      { id: 'ravi', email: 'ravi@example.test', name: 'Ravi', session: session('ravi') },
    ]);
  });

  it('keeps each login’s picture through a switch, until it is changed or removed', () => {
    const photo = () => readLogins().find((login) => login.id === 'asha')?.photo;
    store.set(SESSION_KEY, session('asha'));
    rememberLogin({ id: 'asha', email: 'asha@example.test', name: 'Asha' });
    rememberPhoto('asha', 'data:image/jpeg;base64,AA');
    openLogin(null);
    expect(photo()).toBe('data:image/jpeg;base64,AA');
    openLogin('asha');
    rememberLogin({ id: 'asha', email: 'asha@example.test', name: 'Asha R' });
    expect(photo()).toBe('data:image/jpeg;base64,AA');
    rememberPhoto('asha', null);
    expect(photo()).toBeUndefined();
  });

  it('stays where it is when the other login has to sign in again', () => {
    store.set(SESSION_KEY, session('asha'));
    rememberLogin({ id: 'ravi', email: 'ravi@example.test', name: 'Ravi' });
    expect(openLogin('ravi')).toBe(false);
    expect(openLogin('nobody')).toBe(false);
    expect(store.get(SESSION_KEY)).toBe(session('asha'));
  });

  it('ignores damaged storage', () => {
    store.set('fintrack-logins', '[{"id":1},null,"x"]');
    parkCurrentLogin();
    expect(readLogins()).toEqual([]);
  });
});

describe('the next login', () => {
  const list = ['a', 'b', 'c'].map((id) => ({ id, email: id, name: id, session: 's' }));
  it('goes one along and starts again after the last', () => {
    expect(nextLogin(list, 'a')?.id).toBe('b');
    expect(nextLogin(list, 'c')?.id).toBe('a');
    expect(nextLogin(list, 'a', 'b')?.id).toBe('c');
    expect(nextLogin(list, 'a', 'c')?.id).toBe('b');
    expect(nextLogin(list.slice(0, 1), 'a')).toBeNull();
  });
});
