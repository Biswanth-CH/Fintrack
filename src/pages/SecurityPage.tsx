import { useState } from 'react';
import { EyeOff, KeyRound, LockKeyhole, Trash2 } from 'lucide-react';
import { PageHeader } from '../components/finance/PageHeader';
import { Modal } from '../components/Modal';
import { PinPad } from '../components/PinPad';
import { SettingsLink, SettingsSwitch } from '../components/SettingsRow';
import { LOCK_TABS, type LockTab } from '../domain/lock';
import { changeLock, openDoor, removePin, setPin, tryPin, useLock } from '../store/lockStore';
import { showToast } from '../store/toastStore';
import { updateUiPreferences, useUiPreferences } from '../store/uiPreferencesStore';
import type { PageProps } from './pageProps';

const TAB_NAME: Record<LockTab, string> = { home: 'Home', analytics: 'Reports', transactions: 'Transactions', profile: 'Profile' };

/** Profile → Security. With a PIN set, the page itself asks for it: whoever can change the lock could open it. */
export function SecurityPage({ goBack }: PageProps) {
  const { lock } = useLock();
  const hideBalances = useUiPreferences((p) => p.hideBalances);
  const [allowed, setAllowed] = useState(lock === null);
  /** What to switch on once the PIN is chosen; null while no PIN is being chosen. */
  const [choosing, setChoosing] = useState<{ app: boolean; tabs: LockTab[] } | null>(null);
  const [first, setFirst] = useState<string | null>(null);

  if (!allowed && lock) {
    return (
      <div className="page">
        <PageHeader title="Security" onBack={goBack} />
        <div className="tab-lock">
          <PinPad
            title="Enter your PIN to change security"
            onEnter={async (pin) => {
              const problem = await tryPin(pin);
              if (!problem) setAllowed(true);
              return problem;
            }}
          />
        </div>
      </div>
    );
  }

  const choose = (start: { app: boolean; tabs: LockTab[] }) => {
    setFirst(null);
    setChoosing(start);
  };
  const enter = async (pin: string): Promise<string | null> => {
    if (first === null) {
      setFirst(pin);
      return null;
    }
    if (pin !== first) {
      setFirst(null);
      return 'The PINs didn’t match. Try again.';
    }
    try {
      await setPin(pin, choosing ?? {});
    } catch {
      setFirst(null);
      return 'This browser can’t store a PIN.';
    }
    setAllowed(true);
    setChoosing(null);
    showToast(lock ? 'PIN changed' : 'PIN set');
    return null;
  };
  const lockTab = (tab: LockTab, on: boolean) => {
    if (!lock) return on && choose({ app: false, tabs: [tab] });
    if (on) openDoor(tab);
    changeLock({ tabs: LOCK_TABS.filter((each) => (each === tab ? on : lock.tabs.includes(each))) });
  };

  return (
    <div className="page">
      <PageHeader title="Security" onBack={goBack} />
      <section className="card settings-list" aria-label="App lock">
        <SettingsSwitch icon={LockKeyhole} label="Lock FinTrack" checked={lock?.app === true} onChange={(on) => (lock ? changeLock({ app: on }) : on && choose({ app: true, tabs: [] }))} testId="lock-app" />
        <SettingsSwitch icon={EyeOff} label="Hide balances" hint="Tap the eye on Home to show them" checked={hideBalances} onChange={(on) => updateUiPreferences(() => ({ hideBalances: on }))} testId="hide-balances" />
      </section>
      <section className="group" aria-label="Lock some tabs">
        <h2 className="group__title">Lock only some tabs</h2>
        <div className="card settings-list">
          {LOCK_TABS.map((tab) => (
            <SettingsSwitch key={tab} label={TAB_NAME[tab]} checked={lock?.tabs.includes(tab) === true} onChange={(on) => lockTab(tab, on)} testId={`lock-${tab}`} />
          ))}
        </div>
      </section>
      {lock && (
        <section className="card settings-list" aria-label="PIN">
          <SettingsLink icon={KeyRound} label="Change PIN" onOpen={() => choose({ app: lock.app, tabs: lock.tabs })} testId="change-pin" />
          <SettingsLink
            icon={Trash2}
            label="Remove PIN"
            onOpen={() => {
              removePin();
              showToast('PIN removed');
            }}
            testId="remove-pin"
          />
        </section>
      )}
      <Modal isOpen={choosing !== null} onClose={() => setChoosing(null)} title={lock ? 'Change PIN' : 'Set a PIN'}>
        <PinPad title={first === null ? 'Choose 4 digits' : 'Enter them again'} onEnter={enter} />
      </Modal>
    </div>
  );
}
