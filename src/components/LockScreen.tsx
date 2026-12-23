import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { LockKeyhole } from 'lucide-react';
import { useAuth } from '../auth/AuthProvider';
import type { LockTab } from '../domain/lock';
import { openDoor, removePin, setRevealed, tryPin, useLock } from '../store/lockStore';
import { Brand } from './Brand';
import { ConfirmDialog } from './ConfirmDialog';
import { Modal } from './Modal';
import { PinPad } from './PinPad';

/** The way back in for someone who forgot the PIN: their password, on a fresh sign-in. */
function ForgotPin() {
  const { signOut } = useAuth();
  const [asking, setAsking] = useState(false);
  return (
    <>
      <button type="button" className="link-button" onClick={() => setAsking(true)} data-testid="forgot-pin">
        Forgot PIN?
      </button>
      <ConfirmDialog
        isOpen={asking}
        title="Log out to reset the PIN?"
        description="Then sign in again. Your data is kept."
        confirmLabel="Log out"
        destructive
        onCancel={() => setAsking(false)}
        onConfirm={() => {
          setAsking(false);
          // The PIN goes only once this device is really signed out.
          void signOut().then(removePin, () => undefined);
        }}
      />
    </>
  );
}

/**
 * Covers the whole app until the PIN is entered. The page underneath stays as it was (a half-written
 * form too) but can't be reached, by touch, keyboard or screen reader.
 */
export function AppLock() {
  const { lock, open, covered } = useLock();
  const ref = useRef<HTMLDivElement>(null);
  const locked = lock?.app === true && !open.has('app');
  const shown = locked || covered;
  useEffect(() => {
    if (!shown) return undefined;
    const others = [...document.body.children].filter((node): node is HTMLElement => node instanceof HTMLElement && !node.contains(ref.current) && !node.inert);
    others.forEach((node) => (node.inert = true));
    ref.current?.focus();
    return () => others.forEach((node) => (node.inert = false));
  }, [shown]);
  if (!shown) return null;
  return createPortal(
    <div ref={ref} className="app-lock" role="dialog" aria-modal="true" aria-label="FinTrack is locked" tabIndex={-1} data-testid="app-lock">
      <Brand />
      {locked && (
        <>
          <PinPad
            title="Enter your PIN"
            onEnter={async (pin) => {
              const problem = await tryPin(pin);
              if (!problem) openDoor('app');
              return problem;
            }}
          />
          <ForgotPin />
        </>
      )}
    </div>,
    document.body,
  );
}

/** In place of a locked tab's page. The other tabs keep working. */
export function TabLock({ tab, title }: { tab: LockTab; title: string }) {
  return (
    <div className="page tab-lock" data-testid="tab-lock">
      <LockKeyhole size={30} aria-hidden="true" className="tab-lock__icon" />
      <PinPad
        key={tab}
        title={`Enter your PIN to open ${title}`}
        onEnter={async (pin) => {
          const problem = await tryPin(pin);
          if (!problem) openDoor(tab);
          return problem;
        }}
      />
      <ForgotPin />
    </div>
  );
}

/** Shows hidden balances for now: straight away, or after the PIN when there is one. */
export function useReveal(): { reveal: () => void; dialog: JSX.Element } {
  const { lock } = useLock();
  const [asking, setAsking] = useState(false);
  return {
    reveal: () => (lock ? setAsking(true) : setRevealed(true)),
    dialog: (
      <Modal isOpen={asking} onClose={() => setAsking(false)} title="Show balances">
        <PinPad
          title="Enter your PIN"
          onEnter={async (pin) => {
            const problem = await tryPin(pin);
            if (!problem) {
              setAsking(false);
              setRevealed(true);
            }
            return problem;
          }}
        />
      </Modal>
    ),
  };
}
