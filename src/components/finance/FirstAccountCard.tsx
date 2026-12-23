import { Landmark } from 'lucide-react';
import { onlyHasCash } from '../../domain/ledger';
import { useOnlineStatus } from '../../hooks/useOnlineStatus';
import { useFinance } from '../../store/financeStore';
import { updateUiPreferences, usePreferencesKnown, useUiPreferences } from '../../store/uiPreferencesStore';

/**
 * Home, for someone who only has the cash account: add the first real one, or skip for good. Waits for the
 * server's accounts and settings, so it never flashes for others. Offline the device copy decides.
 */
export function FirstAccountCard({ onAdd }: { onAdd: () => void }) {
  const isNew = useFinance((s) => onlyHasCash(s.accounts));
  const fromCache = useFinance((s) => s.fromCache);
  const skipped = useUiPreferences((p) => p.firstAccountSkipped);
  const known = usePreferencesKnown();
  const online = useOnlineStatus();
  if (!isNew || skipped || (online && (fromCache || !known))) return null;
  return (
    <section className="card first-account" aria-labelledby="first-account" data-testid="first-account">
      <Landmark size={28} aria-hidden="true" />
      <h2 id="first-account" className="first-account__title">
        Add your bank account
      </h2>
      <div className="action-row">
        <button type="button" className="button button--primary button--small" onClick={onAdd} data-testid="first-account-add">
          Add account
        </button>
        <button type="button" className="button button--ghost button--small" onClick={() => updateUiPreferences(() => ({ firstAccountSkipped: true }))} data-testid="first-account-skip">
          Skip
        </button>
      </div>
    </section>
  );
}
