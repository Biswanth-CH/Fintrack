import { useEffect, useRef, useState, type ReactNode } from 'react';
import { prefersReducedMotion } from '../../utils/motion';

const FADE_MS = 220;

/**
 * Skeleton → content without a jump: both share one grid cell, so while the skeleton dissolves the
 * content is already in place beneath it. Content that was ready from the start never shows one.
 */
export function SkeletonHandoff({ loading, skeleton, children }: { loading: boolean; skeleton: ReactNode; children: ReactNode }) {
  const wasLoading = useRef(loading);
  const [leaving, setLeaving] = useState(false);
  if (wasLoading.current !== loading) {
    wasLoading.current = loading;
    if (!loading && !leaving && !prefersReducedMotion()) setLeaving(true);
  }
  useEffect(() => {
    if (!leaving) return undefined;
    const timer = window.setTimeout(() => setLeaving(false), FADE_MS);
    return () => window.clearTimeout(timer);
  }, [leaving]);
  return (
    <div className="handoff">
      {!loading && <div className={`handoff__content${leaving ? ' is-arriving' : ''}`}>{children}</div>}
      {(loading || leaving) && (
        <div className={`handoff__skeleton${loading ? '' : ' is-leaving'}`} aria-hidden={!loading || undefined}>
          {skeleton}
        </div>
      )}
    </div>
  );
}
