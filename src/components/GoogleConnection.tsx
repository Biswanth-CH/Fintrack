import { useEffect, useState } from 'react';
import { errorMessage } from '../services/cloud/cloudErrors';
import { getSignInMethods, isGoogleEnabled, linkGoogle, unlinkGoogle, type SignInMethods } from '../services/cloud/googleAuth';
import { showToast } from '../store/toastStore';
import { ConfirmDialog } from './ConfirmDialog';
import { GoogleLogo } from './GoogleButton';

/** Profile row: connect or disconnect a Google account. Hidden while Google is not switched on. */
export function GoogleConnection() {
  const [methods, setMethods] = useState<SignInMethods | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirming, setConfirming] = useState(false);

  useEffect(() => {
    let live = true;
    void isGoogleEnabled().then(async (on) => {
      if (!on) return;
      const next = await getSignInMethods().catch(() => null);
      if (live) setMethods(next);
    });
    const restored = () => setBusy(false);
    window.addEventListener('pageshow', restored);
    return () => {
      live = false;
      window.removeEventListener('pageshow', restored);
    };
  }, []);

  if (!methods) return null;
  const { google, canUnlink } = methods;

  const connect = () => {
    setBusy(true);
    linkGoogle().catch((error: unknown) => {
      setBusy(false);
      showToast(errorMessage(error), 'error');
    });
  };
  const disconnect = async () => {
    if (!google) return;
    setConfirming(false);
    setBusy(true);
    try {
      await unlinkGoogle(google.identity);
      setMethods(await getSignInMethods());
      showToast('Google disconnected');
    } catch (error) {
      showToast(errorMessage(error), 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="settings-row" data-testid="google-connection">
      <GoogleLogo />
      <span className="settings-row__label">
        Google
        <span className="settings-row__hint">
          {google ? `Connected${google.email ? `: ${google.email}` : ''}.${canUnlink ? '' : ' It is your only way to sign in.'}` : 'Connect it to sign in without your password. Your data stays the same.'}
        </span>
      </span>
      {(!google || canUnlink) && (
        <button type="button" className="button button--ghost button--small" disabled={busy} onClick={google ? () => setConfirming(true) : connect} data-testid={google ? 'google-disconnect' : 'google-connect'}>
          {google ? 'Disconnect' : 'Connect'}
        </button>
      )}
      <ConfirmDialog
        isOpen={confirming}
        title="Disconnect Google?"
        description="You will sign in with your email and password from now on. Make sure you know your password. Your data is not affected."
        confirmLabel="Disconnect"
        icon={<GoogleLogo size={24} />}
        destructive
        onCancel={() => setConfirming(false)}
        onConfirm={() => void disconnect()}
      />
    </div>
  );
}
