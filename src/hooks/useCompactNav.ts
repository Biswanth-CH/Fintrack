import { useCallback, useEffect, useRef, useState } from 'react';
import { nextNavSize, type NavScroll } from '../utils/navSize';
import { prefersReducedMotion } from '../utils/motion';
import { SCROLLER_ID } from './useScrollShell';

/**
 * Whether the tab bar is in its small size: while reading down a page. Scrolling up, reaching the end,
 * opening another page or using the bar brings it back. Only its drawing scales; the room it takes
 * stays the same, so the page never moves with it.
 */
export function useCompactNav(page: string): { compact: boolean; expand: () => void } {
  const [compact, setCompact] = useState(false);
  const state = useRef<NavScroll>({ top: 0, turn: 0, compact: false });

  const expand = useCallback(() => {
    state.current = { ...state.current, turn: state.current.top, compact: false };
    setCompact(false);
  }, []);

  useEffect(expand, [page, expand]);

  useEffect(() => {
    const scroller = document.getElementById(SCROLLER_ID);
    if (!scroller) return undefined;
    const onScroll = () => {
      // A form's own footer sits right above the bar: the two keep their places.
      const still = prefersReducedMotion() || document.querySelector('.form-footer') !== null;
      state.current = nextNavSize(state.current, scroller.scrollTop, scroller.scrollHeight - scroller.clientHeight, still);
      setCompact(state.current.compact);
    };
    scroller.addEventListener('scroll', onScroll, { passive: true });
    return () => scroller.removeEventListener('scroll', onScroll);
  }, []);

  return { compact, expand };
}
