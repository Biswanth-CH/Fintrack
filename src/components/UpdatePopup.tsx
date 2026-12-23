import { useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { applyUpdate, dismissUpdate, usePwaState } from '../lib/pwa';
import { Modal } from './Modal';

/**
 * Offers a new version when the app is opened. Updating only swaps the app's own files: the sign-in
 * and changes that haven't synced stay on the device, and a save under way finishes first.
 */
export function UpdatePopup({ busy }: { busy: boolean }) {
  const { updateAvailable, updating } = usePwaState();
  const [stillSaving, setStillSaving] = useState(false);
  const update = async () => {
    setStillSaving(false);
    if (!(await applyUpdate())) setStillSaving(true);
  };
  return (
    <Modal isOpen={updateAvailable && (updating || !busy)} onClose={() => !updating && dismissUpdate()} title="Update available" description="A new version is ready. You stay signed in." icon={<RefreshCw size={28} aria-hidden="true" />}>
      {stillSaving && (
        <p className="inline-alert" role="alert">
          A save is still running. Try again in a moment.
        </p>
      )}
      <div className="modal__actions">
        <button type="button" className="button button--ghost" onClick={dismissUpdate} disabled={updating}>
          Later
        </button>
        <button type="button" className="button button--primary" onClick={() => void update()} disabled={updating} data-testid="update-now">
          {updating ? 'Updating…' : 'Update'}
        </button>
      </div>
    </Modal>
  );
}
