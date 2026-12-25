import { CloudDownload } from 'lucide-react';
import { applyUpdate, usePwaState } from '../lib/pwa';
import { showToast } from '../store/toastStore';

/** Update app (Profile): for whoever closed the popup. Only there while a new version waits. */
export function UpdateRow() {
  const { updateWaiting, updating } = usePwaState();
  if (!updateWaiting) return null;
  const update = async () => {
    if (!(await applyUpdate())) showToast('A save is still running. Try again in a moment.', 'error');
  };
  return (
    <button type="button" className="settings-row" onClick={() => void update()} disabled={updating} data-testid="update-app">
      <span className="tx-row__icon">
        <CloudDownload size={20} aria-hidden="true" />
      </span>
      <span className="settings-row__label">App update</span>
      <span className="settings-row__action">{updating ? 'Updating…' : 'Update'}</span>
    </button>
  );
}
