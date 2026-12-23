import { useEffect, useState, useSyncExternalStore, type ComponentType } from 'react';
import { AuthProvider, useAuth } from './auth/AuthProvider';
import { BottomNavPlaceholder } from './components/BottomNavPlaceholder';
import { ErrorBoundary } from './components/ErrorBoundary';
import { SkeletonScreen } from './components/ui/Skeleton';
import { savedSessionUser } from './lib/sessionFetch';
import { SUPABASE_CONFIG } from './lib/supabaseConfig';
import { openingRoute } from './utils/openingScreen';
import { useLoginSlide } from './hooks/useLoginSlide';
import { AuthPage, ResetPasswordPage } from './pages/AuthPage';
import { SetupRequiredPage } from './pages/SetupRequiredPage';

/** A saved session means the app (with its tab bar) is about to appear, not the sign-in page. */
function hasSavedSession(): boolean {
  try {
    return savedSessionUser() !== null;
  } catch {
    return false;
  }
}

/** The loading screen already has the shape of the screen the app opens on. */
function opensHome(): boolean {
  try {
    return openingRoute(savedSessionUser()?.id ?? null).name === 'home';
  } catch {
    return true;
  }
}

/**
 * The signed-in app is its own download, so the sign-in page opens without waiting for it. With a saved
 * session it is fetched at once, beside the session check; otherwise while the person signs in.
 */
let shell: ComponentType | null = null;
let fetching: Promise<unknown> | null = null;
const waiting = new Set<() => void>();
function fetchShell(): Promise<unknown> {
  fetching ??= import('./AppShell').then(
    (module) => {
      shell = module.AppShell;
      waiting.forEach((tell) => tell());
    },
    (error: unknown) => {
      fetching = null; // no connection just now: the next try asks again
      throw error;
    },
  );
  return fetching;
}
if (SUPABASE_CONFIG.ok && hasSavedSession()) void fetchShell().catch(() => undefined);

function onShell(tell: () => void): () => void {
  waiting.add(tell);
  return () => waiting.delete(tell);
}

/** Null until it is ready to draw. Failing to fetch it is shown by the error boundary, with Reload. */
function useShell(needed: boolean): ComponentType | null {
  // Read through a store, not an effect: it can arrive at any moment, also between a render and its effects.
  const ready = useSyncExternalStore(onShell, () => shell);
  const [error, setError] = useState<unknown>(null);
  useEffect(() => {
    if (ready) return undefined;
    let live = true;
    // On the sign-in page it waits until the page itself is done.
    const timer = window.setTimeout(() => void fetchShell().catch((cause: unknown) => live && needed && setError(cause)), needed ? 0 : 1000);
    return () => {
      live = false;
      window.clearTimeout(timer);
    };
  }, [needed, ready]);
  if (needed && error && !ready) throw error;
  return ready;
}

function Gate() {
  const { status } = useAuth();
  const Shell = useShell(status === 'signed-in');
  // After a switch the app itself says when it is drawn; here only when it turns out to need signing in.
  useLoginSlide(status === 'signed-out' || status === 'recovery');
  useEffect(() => {
    if (status !== 'signed-in') document.title = 'FinTrack';
    // Every new sign-in is a fresh opening (a reload of a signed-in session keeps its page).
    if (status === 'signed-out' && ((window.location.hash !== '' && window.location.hash !== '#/') || window.history.state !== null)) {
      window.history.replaceState(null, '', `${window.location.pathname}${window.location.search}#/`);
    }
  }, [status]);

  // One and the same loading screen for the session check and the download.
  if (status === 'loading' || (status === 'signed-in' && !Shell)) {
    return (
      <>
        <div className="app-scroll">
          <main className="app app--with-nav">
            <SkeletonScreen variant={opensHome() ? 'dashboard' : 'list'} label="Restoring your session…" />
          </main>
        </div>
        {hasSavedSession() && <BottomNavPlaceholder />}
      </>
    );
  }
  if (status === 'recovery') {
    return (
      <main className="app">
        <ResetPasswordPage />
      </main>
    );
  }
  if (status === 'signed-out') {
    return (
      <main className="app">
        <AuthPage />
      </main>
    );
  }
  return Shell && <Shell />;
}

export default function App() {
  if (!SUPABASE_CONFIG.ok) {
    return (
      <main className="app">
        <SetupRequiredPage problems={SUPABASE_CONFIG.problems} />
      </main>
    );
  }
  return (
    <ErrorBoundary fullPage>
      <AuthProvider>
        <Gate />
      </AuthProvider>
    </ErrorBoundary>
  );
}
