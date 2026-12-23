import { useEffect, useId, useRef, useState } from 'react';
import { Mail, MailCheck } from 'lucide-react';
import { useAuth } from '../auth/AuthProvider';
import { PageHeader } from '../components/finance/PageHeader';
import { GoogleConnection } from '../components/GoogleConnection';
import { SaveButton, type SaveState } from '../components/motion/SaveButton';
import { SkeletonBlock } from '../components/ui/Skeleton';
import { changePassword, MIN_PASSWORD_LENGTH, requestPasswordReset, WRONG_PASSWORD_MESSAGE } from '../services/cloud/authService';
import { errorMessage } from '../services/cloud/cloudErrors';
import { getSignInMethods } from '../services/cloud/googleAuth';
import { showToast } from '../store/toastStore';
import { refuse } from '../utils/shake';
import { PasswordField } from './AuthPage';
import type { PageProps } from './pageProps';

const CHECK_MS = 560;
const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const offline = (what: string) => (navigator.onLine === false ? `You’re offline. ${what} needs a connection.` : null);

/** Supabase sends one reset email a minute per person. Kept while the app is open, not only this page. */
const RESEND_MS = 60_000;
let lastSent = { email: '', at: -Infinity };
const waitFor = (email: string) => (lastSent.email === email ? Math.max(0, Math.ceil((lastSent.at + RESEND_MS - Date.now()) / 1000)) : 0);

function ResetLink({ email, first }: { email: string; /** They have no password yet. */ first: boolean }) {
  const [wait, setWait] = useState(() => waitFor(email));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const waiting = wait > 0;
  useEffect(() => {
    if (!waiting) return undefined;
    const timer = window.setInterval(() => setWait(waitFor(email)), 1000);
    return () => window.clearInterval(timer);
  }, [waiting, email]);

  const send = async () => {
    if (busy || waiting) return;
    setError(null);
    const problem = offline('Sending the link');
    if (problem) return setError(refuse(problem));
    setBusy(true);
    try {
      await requestPasswordReset(email);
      lastSent = { email, at: Date.now() };
      setWait(waitFor(email));
    } catch (cause) {
      setError(refuse(errorMessage(cause)));
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="card form" aria-label={first ? 'Set a password' : 'Forgot password'}>
      <h2 className="card__title">{first ? 'Set a password' : 'Forgot password?'}</h2>
      {waiting ? (
        <p className="inline-success" role="status" data-testid="reset-sent">
          <MailCheck size={16} aria-hidden="true" /> Link sent to {email}
        </p>
      ) : (
        <p className="card__text">{first ? 'You sign in with Google. A link by email lets you add a password.' : 'Get a link by email to choose a new one.'}</p>
      )}
      {error && (
        <p className="inline-alert" role="alert">
          {error}
        </p>
      )}
      <button type="button" className="button button--ghost" onClick={() => void send()} disabled={busy || waiting} data-testid="send-reset">
        <Mail size={18} aria-hidden="true" /> {busy ? 'Sending…' : waiting ? `Send again in ${wait}s` : 'Email me a link'}
      </button>
    </section>
  );
}

function PasswordForm({ email, onChanged }: { email: string; onChanged: () => void }) {
  const id = useId();
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [again, setAgain] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [state, setState] = useState<SaveState>('idle');
  const busy = useRef(false);
  const open = useRef(true);
  useEffect(() => {
    open.current = true;
    return () => {
      open.current = false;
    };
  }, []);

  const submit = async () => {
    if (busy.current) return;
    const problem = !current
      ? 'Enter your current password.'
      : next.length < MIN_PASSWORD_LENGTH
        ? `Password must be at least ${MIN_PASSWORD_LENGTH} characters.`
        : next !== again
          ? 'The passwords don’t match.'
          : next === current
            ? 'Choose a password that is different from your current one.'
            : offline('Changing your password');
    if (problem) return setError(refuse(problem));
    busy.current = true;
    setError(null);
    setState('saving');
    try {
      await Promise.all([changePassword(email, current, next), pause(480)]);
      setState('saved');
      await pause(CHECK_MS);
      showToast('Password updated');
      if (open.current) onChanged();
    } catch (cause) {
      const message = errorMessage(cause);
      setError(refuse(message));
      setState('idle');
      if (message === WRONG_PASSWORD_MESSAGE) document.getElementById(`${id}-current`)?.focus();
    } finally {
      busy.current = false;
    }
  };

  return (
    <section className="card">
      <form
        id={`${id}-form`}
        className="form"
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          void submit();
        }}
      >
        <h2 className="card__title">Change password</h2>
        {/* Tells password managers whose password this is. */}
        <input type="email" name="username" autoComplete="username" value={email} readOnly tabIndex={-1} aria-hidden="true" className="visually-hidden" />
        <PasswordField id={`${id}-current`} label="Current password" value={current} onChange={setCurrent} autoComplete="current-password" testId="current-password" />
        <PasswordField id={`${id}-next`} label="New password" value={next} onChange={setNext} autoComplete="new-password" testId="new-password" hint={`At least ${MIN_PASSWORD_LENGTH} characters.`} />
        <PasswordField id={`${id}-again`} label="Confirm new password" value={again} onChange={setAgain} autoComplete="new-password" testId="confirm-password" />
        {error && (
          <p className="inline-alert" role="alert">
            {error}
          </p>
        )}
        <SaveButton state={state} form={`${id}-form`} testId="save-password" />
        <p className="field__hint">Your other devices will ask you to sign in again.</p>
      </form>
    </section>
  );
}

/** Profile → Security → Account: how this login signs in. */
export function LoginPage({ goBack }: PageProps) {
  const { user } = useAuth();
  const email = user?.email ?? '';
  /** Null while loading. If it can't be loaded, most people have a password. */
  const [hasPassword, setHasPassword] = useState<boolean | null>(null);
  useEffect(() => {
    let live = true;
    getSignInMethods().then(
      (methods) => live && setHasPassword(methods.hasPassword),
      () => live && setHasPassword(true),
    );
    return () => {
      live = false;
    };
  }, []);

  return (
    <div className="page">
      <PageHeader title="Account" onBack={goBack} />
      <section className="card settings-list" aria-label="Sign-in">
        <div className="settings-row">
          <span className="tx-row__icon">
            <Mail size={20} aria-hidden="true" />
          </span>
          <span className="settings-row__label">
            Email
            <span className="settings-row__hint">{email}</span>
          </span>
        </div>
        <GoogleConnection />
      </section>
      {hasPassword === null ? (
        <SkeletonBlock height={320} radius={24} />
      ) : (
        <>
          {hasPassword && <PasswordForm email={email} onChanged={goBack} />}
          <ResetLink email={email} first={!hasPassword} />
        </>
      )}
    </div>
  );
}
