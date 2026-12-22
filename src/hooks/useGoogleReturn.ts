import { useEffect } from 'react';
import type { AuthUser } from '../auth/AuthProvider';
import { INITIAL_AUTH_REDIRECT, INITIAL_GOOGLE_ACTION } from '../services/cloud/authService';
import { getSignInMethods } from '../services/cloud/googleAuth';
import { showToast } from '../store/toastStore';

let reported = false;
const NEW_ACCOUNT_MS = 2 * 60_000;

/** After coming back from Google while signed in: says what happened, once. */
export function useGoogleReturn(user: AuthUser | null): void {
  const userId = user?.id ?? null;
  const createdAt = user?.createdAt ?? '';
  useEffect(() => {
    if (!userId || reported || !INITIAL_GOOGLE_ACTION) return;
    const { errorMessage, hasAuthCode } = INITIAL_AUTH_REDIRECT;
    if (!errorMessage && !hasAuthCode) return; // came back without finishing
    reported = true;
    if (errorMessage) showToast(errorMessage, 'error');
    else if (INITIAL_GOOGLE_ACTION === 'link') {
      getSignInMethods().then(
        ({ google }) => (google ? showToast(`Google connected${google.email ? `: ${google.email}` : ''}`) : showToast('Google could not be connected. Please try again.', 'error')),
        () => undefined, // offline now: Profile shows the real state later
      );
    } else if (Date.now() - Date.parse(createdAt) < NEW_ACCOUNT_MS) {
      showToast('This is a new FinTrack account. If you already had one, log out, sign in to it and connect Google in Profile.', 'info');
    }
  }, [userId, createdAt]);
}
