import { useLayoutEffect, useRef, type ReactNode } from 'react';
import type { RouteDirection } from '../utils/routeMotion';

interface PageLayerProps {
  /** Which page this is, so a card only morphs between two different pages (useCardMorph). */
  page: string;
  /** Drawn beneath the current page while a swipe back is in progress. */
  under: boolean;
  /** Shown already finished: no page entrance and no card cascade (a return the user watched happen). */
  still: boolean;
  direction?: RouteDirection;
  children: ReactNode;
}

/** How long after mounting late content (lazy code, data) is still settled instantly (ms). */
const SETTLE_WINDOW_MS = 3000;

/** Jump every one-shot CSS animation under `root` to its end. Loops (spinners, pulses) keep running. */
function settle(root: HTMLElement): void {
  if (typeof root.getAnimations !== 'function') return;
  for (const animation of root.getAnimations({ subtree: true })) {
    if (typeof CSSAnimation !== 'undefined' && !(animation instanceof CSSAnimation)) continue;
    const end = animation.effect?.getComputedTiming().endTime;
    if (typeof end !== 'number' || !Number.isFinite(end)) continue;
    try {
      animation.finish();
    } catch {
      // An animation that cannot finish is left alone.
    }
  }
}

/**
 * One page of the app. A "still" page was reached by going back (a swipe, or the phone's Back), so
 * the user has already watched the move: it appears exactly as it was left, with no entrance and no
 * card cascade, including content that arrives a moment later.
 */
export function PageLayer({ page, under, still, direction, children }: PageLayerProps) {
  const ref = useRef<HTMLDivElement>(null);
  // Decided once, when the page first mounts.
  const stillAtMount = useRef(still);

  useLayoutEffect(() => {
    const element = ref.current;
    if (!element || !stillAtMount.current) return undefined;
    settle(element);
    const observer = new MutationObserver(() => settle(element));
    observer.observe(element, { childList: true, subtree: true });
    const stop = window.setTimeout(() => observer.disconnect(), SETTLE_WINDOW_MS);
    return () => {
      observer.disconnect();
      window.clearTimeout(stop);
    };
  }, []);

  // A page that is not (or no longer) beneath another never keeps swipe styles: it sits at rest.
  useLayoutEffect(() => {
    const element = ref.current;
    if (!element || under) return;
    element.style.transition = '';
    element.style.transform = '';
    element.style.opacity = '';
  }, [under]);

  return (
    <div
      ref={ref}
      className={`page-transition${under ? ' page-transition--under' : ''}`}
      data-page={page}
      data-direction={stillAtMount.current ? undefined : direction}
      data-still={stillAtMount.current ? '' : undefined}
      aria-hidden={under || undefined}
      {...((under ? { inert: '' } : {}) as object)}
    >
      {children}
    </div>
  );
}
