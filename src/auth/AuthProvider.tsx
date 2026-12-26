import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  INITIAL_AUTH_REDIRECT,
  INITIAL_GOOGLE_ACTION,
  RECOVERY_SESSION_EXPIRED_MESSAGE,
  RECOVERY_WRONG_BROWSER_MESSAGE,
  cleanAuthParamsFromUrl,
  isRecoveryPending,
  onAuthChange,
  setRecoveryPending,
  signOut as signOutRequest,
  switchLogin,
  verifyRecoveryToken,
} from '../services/cloud/authService';
import { forgetLogin, readLogins } from '../lib/logins';
import { bindRequests, savedSessionUser, SESSION_KEY } from '../lib/sessionFetch';
import { errorMessage } from '../services/cloud/cloudErrors';
import { showToast } from '../store/toastStore';
import { googleErrorMessage } from '../services/cloud/googleAuth';

export type AuthStatus = 'loading' | 'signed-out' | 'signed-in' | 'recovery';

export interface AuthUser {
  id: string;
  email: string;
  /** Account creation time (Profile → Joined). */
  createdAt: string;
}

/** One-off message for the sign-in screen (e.g. "session expired", "password updated"). */
export interface AuthNotice {
  tone: 'error' | 'success';
  message: string;
}

interface AuthContextValue {
  status: AuthStatus;
  user: AuthUser | null;
  /** False while a saved sign-in is waiting for a connection: the app shows what this device holds. */
  connected: boolean;
  notice: AuthNotice | null;
  setNotice: (notice: AuthNotice | null) => void;
  /** Logout: signs out of Supabase (Phase 8 also stops sync and clears this user's local cache). */
  signOut: () => Promise<void>;
  /** After the account was deleted: leaves, whatever the server says about a session that is gone. */
  accountDeleted: () => Promise<void>;
  /** After the new password is saved: the app opens, signed in. */
  completePasswordRecovery: () => void;
  /** Leave the Reset Password screen without changing the password. */
  cancelPasswordRecovery: (reason?: 'expired') => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

const RESTORE_PATIENCE_MS = 1200;

/** token-hash links are single-use: verify at most once per page load (StrictMode runs effects twice). */
let recoveryTokenVerification: Promise<void> | null = null;

const initialNotice = (): AuthNotice | null =>
  INITIAL_AUTH_REDIRECT.errorMessage ? { tone: 'error', message: INITIAL_AUTH_REDIRECT.errorMessage } : null;

/**
 * Restores the persisted Supabase session (loading state while it does), follows auth
 * events and runs the password-recovery flow (reused from GymTrack; GymTrack's profile-PIN and
 * multi-profile parts removed). The data store will start / stop with the account in Phase 1.
 *
 * Password recovery
 *  - PKCE link (`?code=`): supabase-js exchanges it and emits PASSWORD_RECOVERY.
 *  - token-hash link (`?token_hash=…&type=recovery`): verified here with verifyOtp,
 *    which also emits PASSWORD_RECOVERY. Works in any browser.
 *  - A per-tab flag keeps the Reset Password screen after a reload.
 *  - Expired / reused / other-browser links end on Sign In with a clear message.
 */
export function AuthProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<AuthStatus>('loading');
  const [user, setUser] = useState<AuthUser | null>(null);
  const [notice, setNotice] = useState<AuthNotice | null>(initialNotice);
  const [verifyingRecoveryLink, setVerifyingRecoveryLink] = useState(() => INITIAL_AUTH_REDIRECT.recoveryTokenHash !== null);
  const [connected, setConnected] = useState(true);
  const manualSignOut = useRef(false);
  const statusRef = useRef<AuthStatus>('loading');
  statusRef.current = status;

  useEffect(() => {
    // Never call Supabase from inside this callback (it can deadlock the client);
    // just record state — effects below react to it.
    const unsubscribe = onAuthChange((event, session) => {
      bindRequests(session?.user.id ?? savedSessionUser()?.id ?? null);
      const nextUser = session?.user ? { id: session.user.id, email: session.user.email ?? '', createdAt: session.user.created_at } : null;
      if (event === 'PASSWORD_RECOVERY' && nextUser) {
        setRecoveryPending(true);
        setUser(nextUser);
        setStatus('recovery');
      } else if (nextUser) {
        setConnected(true);
        setUser(nextUser);
        setNotice(null);
        setStatus((current) => (current === 'recovery' || isRecoveryPending() ? 'recovery' : 'signed-in'));
      } else if (event !== 'SIGNED_OUT' && !INITIAL_AUTH_REDIRECT.hasAuthCode && !isRecoveryPending() && savedSessionUser()) {
        // The saved session couldn't be renewed (no connection yet). Still signed in: supabase-js keeps
        // trying, and only a clear refusal by the server ends it (SIGNED_OUT).
        setConnected(false);
        setUser(savedSessionUser());
        setStatus('signed-in');
      } else {
        const wasRecovering = statusRef.current === 'recovery' || isRecoveryPending();
        if (event === 'SIGNED_OUT' && !manualSignOut.current) {
          if (wasRecovering) setNotice({ tone: 'error', message: RECOVERY_SESSION_EXPIRED_MESSAGE });
          else if (statusRef.current === 'signed-in') setNotice({ tone: 'error', message: 'Your session has ended. Please sign in again.' });
        }
        if (
          event === 'INITIAL_SESSION' &&
          INITIAL_AUTH_REDIRECT.hasAuthCode &&
          !INITIAL_AUTH_REDIRECT.errorMessage &&
          !INITIAL_AUTH_REDIRECT.recoveryTokenHash
        ) {
          // A `?code=` that produced no session: the PKCE verifier lives in another browser,
          // or the link was already used.
          setNotice({ tone: 'error', message: INITIAL_GOOGLE_ACTION ? googleErrorMessage('flow_state', null, INITIAL_GOOGLE_ACTION) : RECOVERY_WRONG_BROWSER_MESSAGE });
        }
        setRecoveryPending(false);
        manualSignOut.current = false;
        setUser(null);
        setStatus('signed-out');
      }
      window.setTimeout(cleanAuthParamsFromUrl, 0);
    });
    return unsubscribe;
  }, []);

  // Another tab switched login or logged out: this one follows from a clean start.
  const userId = user?.id;
  useEffect(() => {
    if (!userId) return undefined;
    const follow = (event: StorageEvent) => {
      if (event.key === SESSION_KEY && savedSessionUser()?.id !== userId) window.location.reload();
    };
    window.addEventListener('storage', follow);
    return () => window.removeEventListener('storage', follow);
  }, [userId]);

  // Renewing a saved session can take half a minute on a bad connection. Open the app meanwhile.
  useEffect(() => {
    if (INITIAL_AUTH_REDIRECT.hasAuthCode || INITIAL_AUTH_REDIRECT.recoveryTokenHash || isRecoveryPending()) return undefined;
    const timer = window.setTimeout(() => {
      const saved = savedSessionUser();
      if (statusRef.current !== 'loading' || !saved) return;
      setConnected(false);
      setUser(saved);
      setStatus('signed-in');
    }, RESTORE_PATIENCE_MS);
    return () => window.clearTimeout(timer);
  }, []);

  // token-hash recovery links: verify once, outside the auth callback.
  useEffect(() => {
    const tokenHash = INITIAL_AUTH_REDIRECT.recoveryTokenHash;
    if (!tokenHash) return;
    let cancelled = false;
    recoveryTokenVerification ??= verifyRecoveryToken(tokenHash);
    recoveryTokenVerification
      .catch((error: unknown) => {
        if (cancelled) return;
        const message = errorMessage(error, 'This password reset link could not be used.');
        // The sign-in screen shows the notice. Someone still signed in never sees that screen.
        if (statusRef.current === 'signed-in') showToast(message, 'error');
        else setNotice({ tone: 'error', message });
      })
      .finally(() => {
        if (!cancelled) setVerifyingRecoveryLink(false);
        window.setTimeout(cleanAuthParamsFromUrl, 0);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const endSession = useCallback(async (nextNotice: AuthNotice | null) => {
    manualSignOut.current = true;
    setRecoveryPending(false);
    // Before the request: the sign-in screen lists the saved logins as soon as the session ends.
    const leaving = savedSessionUser()?.id;
    if (leaving) forgetLogin(leaving);
    try {
      await signOutRequest();
    } finally {
      setUser(null);
      setStatus('signed-out');
      setNotice(nextNotice);
    }
  }, []);

  const signOut = useCallback(() => endSession(null), [endSession]);

  const accountDeleted = useCallback(async () => {
    await endSession({ tone: 'success', message: 'Your account is deleted.' }).catch(() => undefined);
    try {
      window.localStorage.removeItem(SESSION_KEY);
    } catch {
      // Nothing was stored.
    }
  }, [endSession]);

  // The link proved who it is. Supabase has signed out their other devices.
  const completePasswordRecovery = useCallback(() => {
    setRecoveryPending(false);
    setNotice(null);
    setStatus('signed-in');
  }, []);

  const cancelPasswordRecovery = useCallback(
    async (reason?: 'expired') => {
      // Signed in here before the link was opened: that login goes on as it was.
      const id = savedSessionUser()?.id;
      const before = reason ? undefined : readLogins().find((login) => login.id === id && login.session);
      if (before) {
        manualSignOut.current = true;
        setRecoveryPending(false);
        await signOutRequest().catch(() => undefined);
        if (await switchLogin(before.id).catch(() => false)) return;
      }
      await endSession(reason === 'expired' ? { tone: 'error', message: RECOVERY_SESSION_EXPIRED_MESSAGE } : null).catch(() => undefined);
    },
    [endSession],
  );

  const effectiveStatus: AuthStatus = verifyingRecoveryLink && status !== 'recovery' ? 'loading' : status;

  const value = useMemo(
    () => ({ status: effectiveStatus, user, connected, notice, setNotice, signOut, accountDeleted, completePasswordRecovery, cancelPasswordRecovery }),
    [effectiveStatus, user, connected, notice, signOut, accountDeleted, completePasswordRecovery, cancelPasswordRecovery],
  );
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth must be used inside <AuthProvider>.');
  return context;
}
