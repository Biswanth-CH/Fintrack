import { useState } from 'react';
import { X } from 'lucide-react';
import { forgetLogin, readLogins, type SavedLogin } from '../lib/logins';
import { switchLogin } from '../services/cloud/authService';
import { ProfileAvatar } from './ProfileAvatar';

export function LoginText({ login, hint }: { login: Pick<SavedLogin, 'name' | 'email'>; hint?: string }) {
  return (
    <span className="settings-row__label">
      {login.name || login.email.split('@')[0]}
      <span className="settings-row__hint">{hint ?? login.email}</span>
    </span>
  );
}

/** Sign-in screen: go back to a login saved on this device without its password. */
export function SavedLogins({ onPick }: { onPick: (email: string) => void }) {
  const [logins, setLogins] = useState(readLogins);
  const [busy, setBusy] = useState(false);
  if (logins.length === 0) return null;
  const open = (login: SavedLogin) => {
    if (!login.session) return onPick(login.email);
    setBusy(true);
    switchLogin(login.id)
      .catch(() => false)
      .then((done) => {
        if (!done) setBusy(false);
      });
  };
  return (
    <section className="card settings-list" aria-label="Logins on this device" data-testid="saved-logins">
      {logins.map((login) => (
        <div key={login.id} className="login-list__saved">
          <button type="button" className="settings-row" onClick={() => open(login)} disabled={busy} data-testid="saved-login">
            <ProfileAvatar name={login.name || login.email} photoUrl={login.photo} size={38} />
            <LoginText login={login} />
            {login.session ? <span className="login-list__action">Continue</span> : <span className="settings-row__value">Sign in</span>}
          </button>
          {!login.session && (
            <button
              type="button"
              className="icon-button"
              aria-label={`Remove ${login.email} from this list`}
              onClick={() => {
                forgetLogin(login.id);
                setLogins(readLogins());
              }}
            >
              <X size={18} aria-hidden="true" />
            </button>
          )}
        </div>
      ))}
    </section>
  );
}
