import { useEffect, useRef, useState, type ReactNode } from 'react';
import { prefersReducedMotion } from '../../utils/motion';

const FADE_MS = 220;
/** A skeleton only appears when loading takes longer than this (see .handoff__skeleton in shell.css). */
const PATIENCE_MS = 300;

/**
 * Skeleton → content without a jump: both share one grid cell, so while the skeleton dissolves the
 * content makes its own entrance beneath it, the only one. Quick loads never show a skeleton at all.
 */
export function SkeletonHandoff({ loading, skeleton, children }: { loading: boolean; skeleton: ReactNode; children: ReactNode }) {
  const wasLoading = useRef(loading);
  const since = useRef(performance.now());
  const [leaving, setLeaving] = useState(false);
  if (wasLoading.current !== loading) {
    wasLoading.current = loading;
    if (loading) since.current = performance.now();
    else if (!leaving && performance.now() - since.current > PATIENCE_MS && !prefersReducedMotion()) setLeaving(true);
  }
  useEffect(() => {
    if (!leaving) return undefined;
    const timer = window.setTimeout(() => setLeaving(false), FADE_MS);
    return () => window.clearTimeout(timer);
  }, [leaving]);
  return (
    <div className="handoff">
      {!loading && <div className="handoff__content">{children}</div>}
      {(loading || leaving) && (
        <div className={`handoff__skeleton${loading ? '' : ' is-leaving'}`} aria-hidden={!loading || undefined}>
          {skeleton}
        </div>
      )}
    </div>
  );
}
