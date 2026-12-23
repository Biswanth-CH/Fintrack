import { useState } from 'react';
import { Check, ChevronRight, Loader2, Plus, UsersRound } from 'lucide-react';
import { useAuth } from '../auth/AuthProvider';
import { nextLogin, readLogins } from '../lib/logins';
import { switchLogin } from '../services/cloud/authService';
import { useFinance } from '../store/financeStore';
import { useSyncStatus } from '../store/syncEngine';
import { showToast } from '../store/toastStore';
import { Modal } from './Modal';
import { ProfileAvatar } from './ProfileAvatar';
import { LoginText } from './SavedLogins';
import { changesText } from './StatusBanners';

let running = false;
/** The login that was passed over because it has to sign in again: the next double tap goes past it. */
let passed: string | null = null;

/** Opens a saved login, or with null, the sign-in screen for another one. False, with a message, when it can't. */
async function openLogin(id: string | null, slide = false): Promise<boolean> {
  if (running) return false;
  running = true;
  try {
    if (await switchLogin(id, { slide })) return true;
    showToast('Sign in to that login again.', 'error');
  } catch {
    showToast('No room to save another login.', 'error');
  }
  running = false;
  return false;
}

/** Double tap on the Profile tab. False when there is no other login. */
export function switchToNextLogin(currentId: string): boolean {
  if (running) return true;
  const login = nextLogin(readLogins(), currentId, passed);
  if (!login) return false;
  const name = login.name || login.email;
  passed = login.session ? null : login.id;
  if (login.session) {
    showToast(`Switching to ${name}`, 'info', undefined, login);
    void openLogin(login.id, true);
  } else showToast(`${name} has to sign in again`, 'info', { label: 'Sign in', onPress: () => void openLogin(null), lasts: 6000 }, login);
  return true;
}

/** The FinTrack logins saved on this device, and adding another. From Profile, and from holding its tab. */
export function LoginSheet({ isOpen, onClose }: { isOpen: boolean; onClose: () => void }) {
  const { user } = useAuth();
  const name = useFinance((s) => s.profile?.fullName ?? '');
  const photo = useFinance((s) => s.avatarUrl);
  const sync = useSyncStatus();
  const [busy, setBusy] = useState<string | null>(null);
  if (!user) return null;
  const others = readLogins().filter((login) => login.id !== user.id);
  const unsynced = sync.pending + sync.failed.length;

  const go = async (id: string | null) => {
    setBusy(id ?? 'new');
    if (!(await openLogin(id))) setBusy(null);
  };

  return (
    <Modal isOpen={isOpen} onClose={() => busy === null && onClose()} title="Switch login">
      <div className="login-list">
        <div className="settings-row" aria-current="true">
          <ProfileAvatar name={name || user.email} photoUrl={photo} size={38} />
          <LoginText login={{ name, email: user.email }} />
          <Check size={20} aria-label="In use" className="login-list__current" />
        </div>
        {others.map((login) => (
          <button key={login.id} type="button" className="settings-row" onClick={() => void go(login.session ? login.id : null)} disabled={busy !== null} data-testid="saved-login">
            <ProfileAvatar name={login.name || login.email} photoUrl={login.photo} size={38} />
            <LoginText login={login} hint={login.session ? undefined : `${login.email}. Sign in again`} />
            {busy === login.id && <Loader2 size={18} className="spin" aria-hidden="true" />}
          </button>
        ))}
        <button type="button" className="settings-row" onClick={() => void go(null)} disabled={busy !== null} data-testid="add-login">
          <span className="login-list__add">
            <Plus size={20} aria-hidden="true" />
          </span>
          <span className="settings-row__label">Add another login</span>
        </button>
      </div>
      {unsynced > 0 && <p className="modal__note">{changesText(unsynced)} will sync when you switch back.</p>}
    </Modal>
  );
}

/** Profile → Switch login. */
export function LoginSwitcher() {
  const { user } = useAuth();
  const [open, setOpen] = useState(false);
  if (!user) return null;
  const others = readLogins().filter((login) => login.id !== user.id).length;
  return (
    <>
      <button type="button" className="settings-row" onClick={() => setOpen(true)} data-testid="switch-login">
        <span className="tx-row__icon">
          <UsersRound size={20} aria-hidden="true" />
        </span>
        <span className="settings-row__label">Switch login</span>
        {others > 0 && <span className="settings-row__value">{others + 1}</span>}
        <ChevronRight size={18} aria-hidden="true" className="settings-row__chevron" />
      </button>
      <LoginSheet isOpen={open} onClose={() => setOpen(false)} />
    </>
  );
}
