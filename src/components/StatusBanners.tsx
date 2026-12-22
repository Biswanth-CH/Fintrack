import { useEffect, useRef, useState } from 'react';
import { AlertTriangle, CloudOff, CloudUpload, Loader2, RefreshCw, Wifi } from 'lucide-react';
import { useOnlineStatus } from '../hooks/useOnlineStatus';
import { applyUpdate, dismissUpdate, usePwaState } from '../lib/pwa';
import { syncNow } from '../store/financeStore';
import { useSyncStatus } from '../store/syncEngine';

/** How many changes, in words. */
export function changesText(count: number): string {
  return count === 1 ? '1 change' : `${count} changes`;
}

/**
 * Connectivity banner: only what needs the person. Offline, a change the server refused, a session
 * that ended, or changes that have been stuck for a while. Normal syncing happens in silence.
 */
const STUCK_AFTER_MS = 20_000;

/** True once changes can't get through: the session ended, or they have waited far longer than a save takes. */
export function useSyncStuck(): boolean {
  const { pending, needsSignIn } = useSyncStatus();
  const waiting = pending > 0;
  const [late, setLate] = useState(false);
  useEffect(() => {
    setLate(false);
    if (!waiting) return undefined;
    const timer = window.setTimeout(() => setLate(true), STUCK_AFTER_MS);
    return () => window.clearTimeout(timer);
  }, [waiting]);
  return waiting && (needsSignIn || late);
}

export function ConnectivityBanner({ onReview }: { onReview: () => void }) {
  const online = useOnlineStatus();
  const sync = useSyncStatus();
  const [backOnline, setBackOnline] = useState(false);
  const wasOffline = useRef(!online);
  useEffect(() => {
    if (!online) {
      wasOffline.current = true;
      setBackOnline(false);
      return undefined;
    }
    if (!wasOffline.current) return undefined;
    wasOffline.current = false;
    setBackOnline(true);
    const timer = window.setTimeout(() => setBackOnline(false), 4000);
    return () => window.clearTimeout(timer);
  }, [online]);

  const stuck = useSyncStuck();
  const failed = sync.failed.length;
  if (!online) {
    return (
      <div className="status-banner status-banner--offline" role="status" data-testid="offline-banner">
        <CloudOff size={14} aria-hidden="true" />
        <span>
          You’re offline. {sync.pending > 0 ? `${changesText(sync.pending)} saved on this device will sync later.` : 'FinTrack keeps working on this device.'}
        </span>
      </div>
    );
  }
  if (failed > 0) {
    return (
      <div className="status-banner status-banner--failed" role="alert" data-testid="sync-failed-banner">
        <AlertTriangle size={14} aria-hidden="true" />
        <span>{changesText(failed)} couldn’t sync.</span>
        <button type="button" className="link-button" onClick={onReview}>
          Review
        </button>
      </div>
    );
  }
  if (stuck) {
    return (
      <div className="status-banner status-banner--offline" role="status" data-testid="pending-banner">
        <CloudUpload size={14} aria-hidden="true" />
        <span>{sync.needsSignIn ? `Sign in again to sync ${changesText(sync.pending)}.` : `${changesText(sync.pending)} waiting to sync.`}</span>
        <button type="button" className="link-button" onClick={() => void syncNow()} data-testid="sync-now">
          Sync now
        </button>
      </div>
    );
  }
  if (backOnline) {
    return (
      <div className="status-banner status-banner--online" role="status">
        <Wifi size={14} aria-hidden="true" />
        <span>You’re back online. Everything is synced.</span>
      </div>
    );
  }
  return null;
}

/** "A new version is available" — switches only when tapped, after in-flight saves (from GymTrack). */
export function UpdateBanner() {
  const { updateAvailable, updating } = usePwaState();
  const [stillSaving, setStillSaving] = useState(false);
  if (!updateAvailable) return null;
  return (
    <div className="status-banner status-banner--update" role="status" data-testid="update-banner">
      <RefreshCw size={14} aria-hidden="true" />
      <span>{stillSaving ? 'A save is still running. Try again in a moment.' : 'A new version of FinTrack is available.'}</span>
      <button
        type="button"
        className="link-button"
        disabled={updating}
        onClick={async () => {
          setStillSaving(false);
          if (!(await applyUpdate())) setStillSaving(true);
        }}
      >
        {updating ? (
          <>
            <Loader2 size={14} className="spin" aria-hidden="true" /> Finishing saves…
          </>
        ) : (
          'Update'
        )}
      </button>
      {!updating && (
        <button type="button" className="link-button" onClick={dismissUpdate}>
          Later
        </button>
      )}
    </div>
  );
}
