import { useState } from 'react';
import { AlertTriangle, CheckCircle2, CloudOff, Loader2, RefreshCw, RotateCcw, Trash2 } from 'lucide-react';
import { useOnlineStatus } from '../hooks/useOnlineStatus';
import { discardOperation, retryOperation, syncNow, useFinance } from '../store/financeStore';
import { describeOperation } from '../store/operations';
import { useSyncStatus } from '../store/syncEngine';
import { ConfirmDialog } from './ConfirmDialog';
import { changesText } from './StatusBanners';

function timeText(iso: string | null): string {
  if (!iso) return 'not yet';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return 'not yet';
  return date.toLocaleString(undefined, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
}

/**
 * Profile → Sync (Phase 8): where this device stands with the server, Sync now, and every change
 * the server refused, each with Retry or Discard. Nothing is dropped without the person deciding.
 */
export function SyncPanel() {
  const online = useOnlineStatus();
  const sync = useSyncStatus();
  const loadedAt = useFinance((s) => s.loadedAt);
  const [discarding, setDiscarding] = useState<string | null>(null);

  const state = !online
    ? { icon: <CloudOff size={18} aria-hidden="true" />, text: 'Offline', tone: 'warning' }
    : sync.syncing
      ? { icon: <Loader2 size={18} className="spin" aria-hidden="true" />, text: 'Syncing…', tone: 'muted' }
      : sync.failed.length > 0
        ? { icon: <AlertTriangle size={18} aria-hidden="true" />, text: 'Sync failed', tone: 'danger' }
        : sync.pending > 0
          ? { icon: <RefreshCw size={18} aria-hidden="true" />, text: 'Pending changes', tone: 'warning' }
          : { icon: <CheckCircle2 size={18} aria-hidden="true" />, text: 'Online · all changes synced', tone: 'success' };

  return (
    <section className="card sync-panel" aria-labelledby="sync-heading" data-testid="sync-panel">
      <h2 id="sync-heading" className="card__title">
        Sync
      </h2>
      <div className={`sync-panel__state sync-panel__state--${state.tone}`} role="status" data-testid="sync-state">
        {state.icon}
        <span>{state.text}</span>
      </div>
      <dl className="sync-panel__facts">
        <div>
          <dt>Waiting to sync</dt>
          <dd data-testid="sync-pending">{sync.pending === 0 ? 'Nothing' : changesText(sync.pending)}</dd>
        </div>
        <div>
          <dt>Data on this device updated</dt>
          <dd>{timeText(loadedAt)}</dd>
        </div>
      </dl>
      {sync.needsSignIn && <p className="inline-alert">Your session ended. Sign in again to send the waiting changes; they stay saved here.</p>}
      {sync.lastError && sync.pending > 0 && !sync.syncing && <p className="inline-note">Last attempt: {sync.lastError}</p>}
      <button type="button" className="button button--ghost button--block" onClick={() => void syncNow()} disabled={!online || sync.syncing} data-testid="sync-now-profile">
        <RefreshCw size={16} aria-hidden="true" /> Sync now
      </button>

      {sync.failed.length > 0 && (
        <div className="sync-panel__failed">
          <h3 className="sync-panel__subtitle">Couldn’t sync</h3>
          <p className="sync-panel__hint">The server refused these changes, so they are not shown in your balances. Retry after fixing the cause, or discard them.</p>
          <ul className="sync-panel__list" data-testid="sync-failed-list">
            {sync.failed.map((op) => (
              <li key={op.operationId} className="sync-panel__item">
                <div className="sync-panel__item-text">
                  <strong>{describeOperation(op.opType, op.payload)}</strong>
                  <span>{op.lastError ?? 'Refused by the server.'}</span>
                </div>
                <div className="sync-panel__item-actions">
                  <button type="button" className="icon-button" aria-label="Retry" title="Retry" onClick={() => void retryOperation(op.operationId)} disabled={!online} data-testid="sync-retry">
                    <RotateCcw size={18} aria-hidden="true" />
                  </button>
                  <button type="button" className="icon-button icon-button--danger" aria-label="Discard" title="Discard" onClick={() => setDiscarding(op.operationId)} data-testid="sync-discard">
                    <Trash2 size={18} aria-hidden="true" />
                  </button>
                </div>
              </li>
            ))}
          </ul>
        </div>
      )}

      <ConfirmDialog
        isOpen={discarding !== null}
        title="Discard this change?"
        description="It was never saved on the server. Discarding removes it from this device for good."
        confirmLabel="Discard"
        icon={<Trash2 size={24} aria-hidden="true" />}
        destructive
        onCancel={() => setDiscarding(null)}
        onConfirm={() => {
          if (discarding) void discardOperation(discarding);
          setDiscarding(null);
        }}
      />
    </section>
  );
}
