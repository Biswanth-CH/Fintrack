import { useId, useRef, useState } from 'react';
import { Camera, ChevronRight, Landmark, LogOut, Monitor, Moon, Pencil, Sun, Trash2, WalletCards } from 'lucide-react';
import { useAuth } from '../auth/AuthProvider';
import { AccentPicker } from '../components/AccentPicker';
import { GoogleConnection } from '../components/GoogleConnection';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { changesText } from '../components/StatusBanners';
import { InstallRow } from '../components/InstallRow';
import { CustomCards } from '../components/finance/CustomCards';
import { RearrangeButton } from '../components/finance/PageHeader';
import { SyncPanel } from '../components/SyncPanel';
import { CurrencySelect } from '../components/finance/CurrencySelect';
import { Segmented } from '../components/motion/PillBar';
import { ImageCropper } from '../components/ImageCropper';
import { Modal } from '../components/Modal';
import { ProfileAvatar } from '../components/ProfileAvatar';
import { useThemePreference } from '../hooks/useTheme';
import { errorMessage } from '../services/cloud/cloudErrors';
import { setAccentColor } from '../services/accent';
import { clearAvatar, forgetThisDevice, saveProfile, setAvatar, useFinance } from '../store/financeStore';
import { useSyncStatus } from '../store/syncEngine';
import { showToast } from '../store/toastStore';
import type { ThemePreference } from '../types/finance';
import { THEME_PREFERENCES } from '../utils/theme';
import type { PageProps } from './pageProps';

const THEME_ICON: Record<ThemePreference, typeof Sun> = { light: Sun, dark: Moon, system: Monitor };

function formatJoined(iso: string): string {
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? '—' : date.toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' });
}

/**
 * The ONE Profile Settings screen: opened by the Profile tab and by the top-right avatar.
 * Picture, name, email, joined date, theme, accounts, base currency and logout.
 */
export function ProfilePage({ navigate }: PageProps) {
  const { user, signOut } = useAuth();
  const profile = useFinance((s) => s.profile);
  const avatarUrl = useFinance((s) => s.avatarUrl);
  const accountCount = useFinance((s) => s.accounts.filter((a) => a.archivedAt === null).length);
  const [theme, setTheme] = useThemePreference();
  const sync = useSyncStatus();
  const unsynced = sync.pending + sync.failed.length;
  const [logoutOpen, setLogoutOpen] = useState(false);
  const [nameOpen, setNameOpen] = useState(false);
  const [photoMenuOpen, setPhotoMenuOpen] = useState(false);
  const [cropping, setCropping] = useState<File | null>(null);
  const [nameDraft, setNameDraft] = useState('');
  const [busy, setBusy] = useState<'name' | 'photo' | 'currency' | null>(null);
  const [nameError, setNameError] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const nameId = useId();
  const currencyId = useId();

  const email = profile?.email ?? user?.email ?? '';
  const displayName = profile?.fullName || email.split('@')[0] || 'Your profile';

  const changeTheme = (next: ThemePreference) => {
    setTheme(next);
    if (profile && profile.themePreference !== next) {
      saveProfile({ themePreference: next }).catch((error: unknown) => showToast(errorMessage(error), 'error'));
    }
  };

  const changeAccent = (hex: string | null) => {
    setAccentColor(hex);
    if (profile && profile.accentColor !== hex) {
      saveProfile({ accentColor: hex })
        .then(() => showToast(hex ? 'Accent colour updated' : 'Back to FinTrack green'))
        .catch((error: unknown) => showToast(errorMessage(error), 'error'));
    }
  };

  const pickPhoto = (file: File | undefined) => {
    setCropping(file ?? null);
    // Empty again, so choosing the same file later still counts as a change.
    if (fileInput.current) fileInput.current.value = '';
  };
  const cropFailed = (error: unknown) => {
    setCropping(null);
    showToast(errorMessage(error, 'Could not read that picture.'), 'error');
  };
  const savePhoto = async (picture: Blob) => {
    setBusy('photo');
    try {
      await setAvatar(picture);
      setCropping(null);
      showToast('Profile picture updated');
    } catch (error) {
      showToast(errorMessage(error, 'Could not update the picture.'), 'error');
    } finally {
      setBusy(null);
    }
  };

  const saveName = async () => {
    const next = nameDraft.trim();
    if (!next) return setNameError('Enter your name.');
    if (next.length > 120) return setNameError('Keep it under 120 characters.');
    setBusy('name');
    try {
      await saveProfile({ fullName: next });
      setNameOpen(false);
      showToast('Name updated');
    } catch (error) {
      setNameError(errorMessage(error));
    } finally {
      setBusy(null);
    }
  };

  const changeCurrency = async (code: string) => {
    setBusy('currency');
    try {
      await saveProfile({ baseCurrency: code });
      showToast(`Totals now shown in ${code}`);
    } catch (error) {
      showToast(errorMessage(error), 'error');
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="page">
      {!editing && (
        <div className="home-head home-head--end">
          <RearrangeButton onClick={() => setEditing(true)} />
        </div>
      )}
      <CustomCards
        screen="profile"
        editing={editing}
        onDone={() => setEditing(false)}
        cards={[
          {
            id: 'person',
            title: 'Your details',
            content: (
              <section className="card profile-card">
                <button
                  type="button"
                  className="profile-card__photo"
                  onClick={() => (profile?.avatarPath ? setPhotoMenuOpen(true) : fileInput.current?.click())}
                  aria-label={profile?.avatarPath ? 'Change or remove profile picture' : 'Add a profile picture'}
                  disabled={!profile || busy === 'photo'}
                  data-testid="edit-photo"
                >
                  <ProfileAvatar name={displayName} photoUrl={avatarUrl} size={72} />
                  <span className="profile-card__photo-badge">
                    <Camera size={14} aria-hidden="true" />
                  </span>
                </button>
                <input ref={fileInput} type="file" accept="image/*" hidden onChange={(event) => pickPhoto(event.target.files?.[0])} data-testid="photo-input" />
                <div className="profile-card__text">
                  <button
                    type="button"
                    className="profile-card__name profile-card__name--edit"
                    onClick={() => {
                      setNameDraft(profile?.fullName ?? '');
                      setNameError(null);
                      setNameOpen(true);
                    }}
                    disabled={!profile}
                    data-testid="edit-name"
                  >
                    {displayName} <Pencil size={14} aria-hidden="true" />
                  </button>
                  <p className="profile-card__email">{email}</p>
                  <p className="profile-card__meta">Joined {formatJoined(profile?.joinedAt ?? user?.createdAt ?? '')}</p>
                </div>
              </section>
            ),
          },
          {
            id: 'appearance',
            title: 'Appearance',
            content: (
              <section className="card" aria-labelledby="theme-heading">
                <h2 id="theme-heading" className="card__title">
                  Appearance
                </h2>
                <Segmented
                  labelledBy="theme-heading"
                  testPrefix="theme-"
                  value={theme}
                  onChange={changeTheme}
                  options={THEME_PREFERENCES.map(({ value, label }) => {
                    const Icon = THEME_ICON[value];
                    return {
                      value,
                      label: (
                        <>
                          <Icon size={16} aria-hidden="true" /> {label}
                        </>
                      ),
                    };
                  })}
                />
                <h3 className="card__subtitle">Accent colour</h3>
                <AccentPicker onSave={changeAccent} disabled={!profile} />
              </section>
            ),
          },
          { id: 'sync', title: 'Sync', content: <SyncPanel /> },
          {
            id: 'settings',
            title: 'Settings',
            content: (
              <section className="card settings-list">
                <button type="button" className="settings-row" onClick={() => navigate({ name: 'accounts' })} data-testid="manage-accounts">
                  <span className="tx-row__icon">
                    <WalletCards size={18} aria-hidden="true" />
                  </span>
                  <span className="settings-row__label">Accounts</span>
                  <span className="settings-row__value">{accountCount || ''}</span>
                  <ChevronRight size={18} aria-hidden="true" className="settings-row__chevron" />
                </button>
                <div className="settings-row">
                  <span className="tx-row__icon tx-row__icon--income">
                    <Landmark size={18} aria-hidden="true" />
                  </span>
                  <label className="settings-row__label" htmlFor={currencyId}>
                    Base currency
                    <span className="settings-row__hint">Totals are shown in this currency</span>
                  </label>
                  <div className="settings-row__control">
                    <CurrencySelect id={currencyId} value={profile?.baseCurrency ?? 'INR'} onChange={(code) => void changeCurrency(code)} disabled={!profile || busy === 'currency'} compact ariaLabel="Base currency" testId="base-currency" />
                  </div>
                </div>
                <GoogleConnection />
                <InstallRow />
              </section>
            ),
          },
        ]}
      />

      <section className="card settings-list">
        <button type="button" className="settings-row settings-row--danger" onClick={() => setLogoutOpen(true)} data-testid="sign-out">
          <LogOut size={18} aria-hidden="true" />
          <span className="settings-row__label">Log out</span>
        </button>
      </section>

      <Modal isOpen={nameOpen} onClose={() => setNameOpen(false)} title="Your name" placement="top">
        <form
          className="form"
          onSubmit={(event) => {
            event.preventDefault();
            void saveName();
          }}
        >
          <div className="field">
            <label htmlFor={nameId} className="field__label">
              Full name
            </label>
            <input id={nameId} className="field__input" autoComplete="name" maxLength={120} value={nameDraft} onChange={(e) => setNameDraft(e.target.value)} data-autofocus data-testid="name-input" />
            {nameError && <span className="field__error">{nameError}</span>}
          </div>
          <div className="modal__actions">
            <button type="button" className="button button--ghost" onClick={() => setNameOpen(false)}>
              Cancel
            </button>
            <button type="submit" className="button button--primary" disabled={busy === 'name'} data-testid="save-name">
              {busy === 'name' ? 'Saving…' : 'Save'}
            </button>
          </div>
        </form>
      </Modal>

      <Modal isOpen={cropping !== null} onClose={() => setCropping(null)} title="Adjust your picture">
        {cropping && <ImageCropper file={cropping} busy={busy === 'photo'} onCancel={() => setCropping(null)} onConfirm={(picture) => void savePhoto(picture)} onError={cropFailed} />}
      </Modal>

      <Modal isOpen={photoMenuOpen} onClose={() => setPhotoMenuOpen(false)} title="Profile picture">
        <div className="modal__actions modal__actions--stack">
          <button
            type="button"
            className="button button--primary"
            onClick={() => {
              setPhotoMenuOpen(false);
              fileInput.current?.click();
            }}
          >
            <Camera size={18} aria-hidden="true" /> Choose a new picture
          </button>
          <button
            type="button"
            className="button button--danger"
            onClick={() => {
              setPhotoMenuOpen(false);
              setBusy('photo');
              clearAvatar()
                .then(() => showToast('Picture removed'))
                .catch((error: unknown) => showToast(errorMessage(error), 'error'))
                .finally(() => setBusy(null));
            }}
          >
            <Trash2 size={18} aria-hidden="true" /> Remove picture
          </button>
        </div>
      </Modal>

      <ConfirmDialog
        isOpen={logoutOpen}
        title="Log out of FinTrack?"
        description={
          unsynced > 0
            ? `${changesText(unsynced)} on this device haven’t synced yet. They stay saved here and sync the next time you sign in on this device.`
            : 'You’ll be signed out on this device. Your data stays saved in your account; the offline copy on this device is removed.'
        }
        confirmLabel="Log out"
        icon={<LogOut size={24} aria-hidden="true" />}
        destructive
        onCancel={() => setLogoutOpen(false)}
        onConfirm={() => {
          setLogoutOpen(false);
          void forgetThisDevice().finally(() => signOut().catch(() => undefined));
        }}
      />
    </div>
  );
}
