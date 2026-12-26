import { useId, useMemo, useRef, useState, type ReactNode } from 'react';
import { AppWindow, Bell, BriefcaseBusiness, Camera, Github, Landmark, KeyRound, LockKeyhole, LogOut, Monitor, Moon, Palette, Pencil, Plus, ReceiptText, RefreshCw, RotateCcw, Sun, Tags, Trash2, Star, UserX } from 'lucide-react';
import { useAuth } from '../auth/AuthProvider';
import { LoginSwitcher } from '../components/LoginSwitcher';
import { SettingsLink, SettingsWebLink } from '../components/SettingsRow';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { changesText } from '../components/StatusBanners';
import { InstallRow } from '../components/InstallRow';
import { UpdateRow } from '../components/UpdateRow';
import { CustomCards } from '../components/finance/CustomCards';
import { RearrangeButton } from '../components/finance/PageHeader';
import { AccountRow } from '../components/finance/AccountRow';
import { Facts } from '../components/finance/Facts';
import { CurrencySelect } from '../components/finance/CurrencySelect';
import { Select } from '../components/ui/Select';
import { Segmented } from '../components/motion/PillBar';
import { ImageCropper } from '../components/ImageCropper';
import { Modal } from '../components/Modal';
import { ProfileAvatar } from '../components/ProfileAvatar';
import { useAccentColor } from '../services/accent';
import { DEFAULT_ACCENT } from '../utils/themeColor';
import { useThemePreference } from '../hooks/useTheme';
import { errorMessage } from '../services/cloud/cloudErrors';
import { totalInBase } from '../domain/ledger';
import { accountsInTotal, NOTIFICATION_TOPICS, OPEN_SCREENS, type OpenScreen } from '../domain/uiPreferences';
import { useBalanceText } from '../hooks/useBalanceText';
import { useLock } from '../store/lockStore';
import { updateUiPreferences, useUiPreferences } from '../store/uiPreferencesStore';
import { clearAvatar, forgetThisDevice, saveProfile, setAvatar, useFinance } from '../store/financeStore';
import { useSyncStatus } from '../store/syncEngine';
import { showToast } from '../store/toastStore';
import type { ThemePreference } from '../types/finance';
import { THEME_PREFERENCES } from '../utils/theme';
import type { PageProps } from './pageProps';
import { formatDate } from '../utils/intl';
import { refuse } from '../utils/shake';
import { Req } from '../components/ui/Req';

const OPEN_LABEL: Record<OpenScreen, string> = {
  home: 'Home',
  analytics: 'Reports',
  add: 'Add transaction',
  transactions: 'Transactions',
  profile: 'Profile',
  accounts: 'Accounts',
  cards: 'Credit cards',
  budgets: 'Budgets',
  goals: 'Savings goals',
  recurring: 'Recurring',
};
const OPEN_OPTIONS = OPEN_SCREENS.map((value) => ({ value, label: OPEN_LABEL[value] }));

/** Who made the app. */
const GITHUB_URL = 'https://github.com/Biswanth-CH/';
const PORTFOLIO_URL = 'https://biswanth-ch.github.io/Portfolio/';

const THEME_ICON: Record<ThemePreference, typeof Sun> = { light: Sun, dark: Moon, system: Monitor };

function formatJoined(iso: string): string {
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? '—' : formatDate(date, { day: 'numeric', month: 'long', year: 'numeric' });
}

function SettingsSection({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="card settings-section" aria-label={title}>
      <h2 className="card__title">{title}</h2>
      {children}
    </section>
  );
}

/**
 * The ONE Profile Settings screen: opened by the Profile tab and by the top-right avatar.
 * An overview, then one card per subject; anything longer opens on its own page.
 */
export function ProfilePage({ navigate }: PageProps) {
  const { user, signOut } = useAuth();
  const profile = useFinance((s) => s.profile);
  const avatarUrl = useFinance((s) => s.avatarUrl);
  const allAccounts = useFinance((s) => s.accounts);
  const accounts = useMemo(() => allAccounts.filter((a) => a.archivedAt === null), [allAccounts]);
  const categoryCount = useFinance((s) => s.categories.filter((c) => c.archivedAt === null).length);
  const base = useFinance((s) => s.profile?.baseCurrency ?? 'INR');
  const accent = useAccentColor();
  const rates = useFinance((s) => s.rates);
  const excluded = useUiPreferences((p) => p.excludedAccountIds);
  const mutedCount = useUiPreferences((p) => p.mutedTopics.length);
  const hidesBalances = useUiPreferences((p) => p.hideBalances);
  const openOn = useUiPreferences((p) => p.openOn);
  const { lock } = useLock();
  const { balance } = useBalanceText();
  const counted = accountsInTotal(accounts, excluded);
  const total = totalInBase(counted.map((a) => ({ amountMinor: a.balanceMinor, currency: a.currency })), base, rates.quotes);
  const [theme, setTheme] = useThemePreference();
  const sync = useSyncStatus();
  const unsynced = sync.pending + sync.failed.length;
  const [logoutOpen, setLogoutOpen] = useState(false);
  const [nameOpen, setNameOpen] = useState(false);
  const [photoOpen, setPhotoOpen] = useState(false);
  /** Asked once more before the picture goes. */
  const [removing, setRemoving] = useState(false);
  const hasPhoto = Boolean(profile?.avatarPath);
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
    if (next === 'system') updateUiPreferences(() => ({ followsDeviceTheme: true }));
    setTheme(next);
    if (profile && profile.themePreference !== next) {
      saveProfile({ themePreference: next }).catch((error: unknown) => showToast(errorMessage(error), 'error'));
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

  const removePhoto = () => {
    setPhotoOpen(false);
    setBusy('photo');
    clearAvatar()
      .then(() => showToast('Picture removed'))
      .catch((error: unknown) => showToast(errorMessage(error), 'error'))
      .finally(() => setBusy(null));
  };

  const saveName = async () => {
    const next = nameDraft.trim();
    if (!next) return setNameError(refuse('Enter your name.'));
    if (next.length > 120) return setNameError(refuse('Keep it under 120 characters.'));
    setBusy('name');
    try {
      await saveProfile({ fullName: next });
      setNameOpen(false);
      showToast('Name updated');
    } catch (error) {
      setNameError(refuse(errorMessage(error)));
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
              <section className="card">
                <div className="profile-card">
                <button
                  type="button"
                  className="profile-card__photo"
                  onClick={() => {
                    setRemoving(false);
                    setPhotoOpen(true);
                  }}
                  aria-label="Open your profile picture"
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
                </div>
                <div className="profile-overview">
                  <Facts
                    row
                    testId="profile-overview"
                    items={[
                      { label: 'Accounts', value: accounts.length },
                      { label: 'Currency', value: base },
                      { label: 'Balance', value: total.hasValue && counted.length > 0 ? balance(total.totalMinor, base) : '—' },
                    ]}
                  />
                </div>
              </section>
            ),
          },
          {
            id: 'general',
            title: 'General',
            content: (
              <SettingsSection title="General">
                <div className="settings-row">
                  <span className="tx-row__icon">
                    <Landmark size={20} aria-hidden="true" />
                  </span>
                  <label className="settings-row__label" htmlFor={currencyId}>
                    Base currency
                  </label>
                  <div className="settings-row__control">
                    <CurrencySelect id={currencyId} value={base} onChange={(code) => void changeCurrency(code)} disabled={!profile || busy === 'currency'} compact ariaLabel="Base currency" testId="base-currency" />
                  </div>
                </div>
                <div className="settings-row">
                  <span className="tx-row__icon">
                    <AppWindow size={20} aria-hidden="true" />
                  </span>
                  <span className="settings-row__label">Default view on app open</span>
                  <div className="settings-row__control">
                    <Select compact ariaLabel="Default view on app open" value={openOn} options={OPEN_OPTIONS} onChange={(next) => updateUiPreferences(() => ({ openOn: next }))} testId="open-on" />
                  </div>
                </div>
                <SettingsLink icon={Tags} label="Categories" value={categoryCount || undefined} onOpen={() => navigate({ name: 'categories' })} testId="open-categories" />
                <SettingsLink icon={Bell} label="Notifications" value={mutedCount === 0 ? 'On' : mutedCount === NOTIFICATION_TOPICS.length ? 'Off' : 'Some'} onOpen={() => navigate({ name: 'notification-settings' })} testId="open-notification-settings" />
                <SettingsLink icon={RefreshCw} label="Sync" value={sync.failed.length > 0 ? 'Failed' : sync.pending > 0 ? `${sync.pending} waiting` : 'Up to date'} onOpen={() => navigate({ name: 'sync' })} testId="open-sync" />
                <InstallRow />
                <UpdateRow />
              </SettingsSection>
            ),
          },
          {
            id: 'appearance',
            title: 'Appearance',
            content: (
              <SettingsSection title="Appearance">
                <Segmented
                  label="Light or dark"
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
                <SettingsLink
                  icon={Palette}
                  label="Custom theme"
                  value={
                    <span className="theme-dots" aria-hidden="true">
                      <i style={{ background: accent ?? DEFAULT_ACCENT }} />
                    </span>
                  }
                  onOpen={() => navigate({ name: 'theme' })}
                  testId="open-theme"
                />
              </SettingsSection>
            ),
          },
          {
            id: 'accounts',
            title: 'Manage accounts',
            content: (
              <section className="card settings-section" aria-label="Manage accounts">
                <div className="card__header">
                  <h2 className="card__title">Manage accounts</h2>
                  <button type="button" className="link-button" onClick={() => navigate({ name: 'accounts' })} data-testid="manage-accounts">
                    Manage
                  </button>
                </div>
                <div className="list">
                  {accounts.map((account) => (
                    <AccountRow key={account.id} account={account} onOpen={() => navigate({ name: account.kind === 'credit_card' ? 'card' : 'account', id: account.id })} />
                  ))}
                </div>
                <SettingsLink icon={Plus} label="Add account" onOpen={() => navigate({ name: 'account-new' })} testId="profile-add-account" />
              </section>
            ),
          },
          {
            id: 'security',
            title: 'Security',
            content: (
              <SettingsSection title="Security">
                <SettingsLink icon={KeyRound} label="Account and password" onOpen={() => navigate({ name: 'login' })} testId="open-login" />
                <SettingsLink icon={LockKeyhole} label="PIN and privacy" value={lock?.app || (lock && lock.tabs.length > 0) || hidesBalances ? 'On' : 'Off'} onOpen={() => navigate({ name: 'security' })} testId="open-security" />
              </SettingsSection>
            ),
          },
          {
            id: 'data',
            title: 'Your data',
            content: (
              <SettingsSection title="Your data">
                <SettingsLink icon={ReceiptText} label="Transactions" onOpen={() => navigate({ name: 'transaction-settings' })} testId="open-transaction-settings" />
                <SettingsLink icon={RotateCcw} label="Reset" onOpen={() => navigate({ name: 'reset' })} testId="open-reset" />
              </SettingsSection>
            ),
          },
          {
            id: 'feedback',
            title: 'Feedback',
            content: (
              <SettingsSection title="Feedback">
                <SettingsLink icon={Star} label="Rate and suggest" onOpen={() => navigate({ name: 'feedback' })} testId="open-feedback" />
              </SettingsSection>
            ),
          },
          {
            id: 'about',
            title: 'About',
            content: (
              <SettingsSection title="About">
                <p className="about-by">
                  App built by <strong>Biswanth CH</strong>
                </p>
                <SettingsWebLink icon={Github} label="GitHub" href={GITHUB_URL} testId="about-github" />
                <SettingsWebLink icon={BriefcaseBusiness} label="Portfolio" href={PORTFOLIO_URL} testId="about-portfolio" />
              </SettingsSection>
            ),
          },
        ]}
      />

      <section className="card settings-list" aria-label="Logins">
        <LoginSwitcher />
        <button type="button" className="settings-row settings-row--danger" onClick={() => setLogoutOpen(true)} data-testid="sign-out">
          <span className="tx-row__icon">
            <LogOut size={20} aria-hidden="true" />
          </span>
          <span className="settings-row__label">Log out</span>
        </button>
        <button type="button" className="settings-row settings-row--danger" onClick={() => navigate({ name: 'delete-account' })} data-testid="open-delete-account">
          <span className="tx-row__icon">
            <UserX size={20} aria-hidden="true" />
          </span>
          <span className="settings-row__label">Delete account</span>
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
              Full name<Req />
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

      <Modal isOpen={photoOpen} onClose={() => setPhotoOpen(false)} title={removing ? 'Remove your picture?' : 'Profile picture'}>
        <div className="photo-view" role="img" aria-label={hasPhoto ? `Profile picture of ${displayName}` : 'No profile picture yet'} data-testid="photo-view">
          <ProfileAvatar name={displayName} photoUrl={avatarUrl} size={240} />
        </div>
        <div className="modal__actions">
          {hasPhoto && (
            <button type="button" className="button button--ghost" onClick={() => setRemoving(!removing)} data-testid={removing ? 'photo-keep' : 'photo-remove'}>
              {removing ? 'Cancel' : <><Trash2 size={18} aria-hidden="true" /> Remove</>}
            </button>
          )}
          {removing ? (
            <button type="button" className="button button--danger" onClick={removePhoto} data-testid="photo-remove-yes">
              Remove
            </button>
          ) : (
            <button
              type="button"
              className="button button--primary"
              onClick={() => {
                setPhotoOpen(false);
                fileInput.current?.click();
              }}
              data-testid="photo-update"
            >
              <Camera size={18} aria-hidden="true" /> {hasPhoto ? 'Update' : 'Add picture'}
            </button>
          )}
        </div>
      </Modal>

      <ConfirmDialog
        isOpen={logoutOpen}
        title="Log out of FinTrack?"
        description={
          unsynced > 0
            ? `${changesText(unsynced)} not synced yet. They stay here and sync when you sign in again.`
            : 'Your data stays saved in your account.'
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
