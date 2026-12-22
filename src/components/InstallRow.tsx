import { useState } from 'react';
import { ChevronRight, Download } from 'lucide-react';
import { isIosSafari, promptInstall, usePwaState } from '../lib/pwa';
import { showToast } from '../store/toastStore';
import { Modal } from './Modal';

/**
 * Install app (Profile). Uses the browser's own install dialog when it offers one; otherwise shows
 * where to find it. Gone once FinTrack runs as an installed app.
 */
export function InstallRow() {
  const { canInstall, installed } = usePwaState();
  const [helpOpen, setHelpOpen] = useState(false);
  if (installed) return null;
  const install = async () => {
    if (!canInstall) return setHelpOpen(true);
    const outcome = await promptInstall();
    if (outcome === 'accepted') showToast('FinTrack is being installed');
    else if (outcome === 'unavailable') setHelpOpen(true);
  };
  const steps = isIosSafari()
    ? ['Tap the Share button in Safari.', 'Choose “Add to Home Screen”.', 'Tap Add.']
    : ['Open your browser’s menu.', 'Choose “Install app” or “Add to Home screen”.', 'Confirm. If the option is missing, open FinTrack in Chrome, Edge or Safari.'];
  return (
    <>
      <button type="button" className="settings-row" onClick={() => void install()} data-testid="install-app">
        <span className="tx-row__icon" style={{ ['--icon-fill' as string]: '#8b46e8' }}>
          <Download size={18} aria-hidden="true" />
        </span>
        <span className="settings-row__label">
          Install app
          <span className="settings-row__hint">Opens from your home screen</span>
        </span>
        <ChevronRight size={18} aria-hidden="true" className="settings-row__chevron" />
      </button>
      <Modal isOpen={helpOpen} onClose={() => setHelpOpen(false)} title="Install FinTrack">
        <ol className="install-steps">
          {steps.map((step) => (
            <li key={step}>{step}</li>
          ))}
        </ol>
      </Modal>
    </>
  );
}
