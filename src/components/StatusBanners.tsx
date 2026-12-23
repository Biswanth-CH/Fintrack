import { useEffect, useRef, useState } from 'react';
import { AlertTriangle, CloudOff, CloudUpload, Wifi } from 'lucide-react';
import { useOnlineStatus } from '../hooks/useOnlineStatus';
import { syncNow, useFinance } from '../store/financeStore';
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
  const unreachable = useFinance((s) => s.unreachable);
  const [backOnline, setBackOnline] = useState(false);
  const wasOffline = useRef(!online);
  const waiting = sync.pending > 0;
  useEffect(() => {
    if (!online) {
      wasOffline.current = true;
      setBackOnline(false);
      return undefined;
    }
    if (!wasOffline.current) return undefined;
    setBackOnline(true);
    // "Synced" stays for a moment once it is true.
    if (waiting) return undefined;
    const timer = window.setTimeout(() => {
      wasOffline.current = false;
      setBackOnline(false);
    }, 4000);
    return () => window.clearTimeout(timer);
  }, [online, waiting]);

  const stuck = useSyncStuck();
  const failed = sync.failed.length;
  if (!online || (unreachable && !sync.needsSignIn)) {
    return (
      <div className="status-banner status-banner--offline" role="status" data-testid="offline-banner">
        <CloudOff size={14} aria-hidden="true" />
        <span>
          {online ? 'Can’t connect.' : 'You’re offline.'} {sync.pending > 0 ? changesText(sync.pending) : 'Changes'} will sync when you’re back online.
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
        <span>{sync.pending > 0 ? 'Back online. Syncing…' : 'Back online and synced.'}</span>
      </div>
    );
  }
  return null;
}
