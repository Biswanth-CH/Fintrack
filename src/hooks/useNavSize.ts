import { useCallback, useEffect, useRef, type RefObject } from 'react';
import { bounceFrom, bounceSize, NAV_START, NAV_TOUCHED, navRest, navScale, navScroll, springStep, type Feel, type Spring } from '../utils/navSize';
import { prefersReducedMotion } from '../utils/motion';
import { SCROLLER_ID } from './useScrollShell';

/** A page that was just opened is put at its place by the app, not by a finger. */
const OPENING_MS = 400;

/**
 * Draws the tab bar's size: smaller with every px read down a page, larger on the way up, a bounce at the
 * end as strong as the scroll was fast, and a little larger under a finger. It writes one transform per
 * frame straight to the bar, without rendering, and sleeps when nothing moves. The room the bar takes
 * never changes, so the page never moves with it.
 */
export function useNavSize(bar: RefObject<HTMLElement>, page: string, touched: boolean): { expand: () => void } {
  const scroll = useRef(NAV_START);
  const spring = useRef<Spring>({ size: 1, speed: 0 });
  const feel = useRef<Feel>('settle');
  const isTouched = useRef(false);
  const openedAt = useRef(-Infinity);
  const frame = useRef(0);
  const drawnAt = useRef(0);

  const move = useCallback(
    (next: Feel) => {
      feel.current = next;
      if (frame.current) return;
      const draw = (now: number) => {
        const node = bar.current;
        const target = prefersReducedMotion() ? 1 : isTouched.current ? NAV_TOUCHED : navScale(scroll.current.small);
        // The first frame after a rest counts as one normal frame, a stall as a short one.
        const ms = drawnAt.current ? Math.min(64, Math.max(0, now - drawnAt.current)) : 16;
        drawnAt.current = now;
        const state = prefersReducedMotion() ? { size: 1, speed: 0 } : springStep(spring.current, target, feel.current, ms);
        const resting = Math.abs(state.size - target) < 0.0004 && Math.abs(state.speed) < 0.01;
        spring.current = resting ? { size: target, speed: 0 } : state;
        if (node) {
          node.style.transform = spring.current.size === 1 ? '' : `scale(${spring.current.size.toFixed(4)})`;
          node.style.willChange = resting ? '' : 'transform';
        }
        frame.current = resting ? 0 : window.requestAnimationFrame(draw);
        if (resting) drawnAt.current = 0;
      };
      frame.current = window.requestAnimationFrame(draw);
    },
    [bar],
  );

  const expand = useCallback(() => {
    const { top, end } = scroll.current;
    scroll.current = navRest(top, end, performance.now());
    move('settle');
  }, [move]);

  useEffect(() => {
    openedAt.current = performance.now();
    expand();
  }, [page, expand]);

  useEffect(() => {
    if (isTouched.current === touched) return;
    isTouched.current = touched;
    move('settle');
  }, [touched, move]);

  useEffect(() => {
    const scroller = document.getElementById(SCROLLER_ID);
    if (!scroller) return undefined;
    const onScroll = () => {
      const now = performance.now();
      const end = scroller.scrollHeight - scroller.clientHeight;
      // A form's own footer sits right above the bar: the two keep their places.
      if (now - openedAt.current < OPENING_MS || prefersReducedMotion() || document.querySelector('.form-footer') !== null) {
        const before = scroll.current.small;
        scroll.current = navRest(Math.max(0, Math.min(end, scroller.scrollTop)), end, now);
        if (before !== 0) move('settle');
        return;
      }
      const before = scroll.current.small;
      const { state, arrival } = navScroll(scroll.current, scroller.scrollTop, end, now);
      scroll.current = state;
      const past = arrival === null || isTouched.current ? 0 : bounceSize(arrival);
      if (past > 0) {
        spring.current = bounceFrom(spring.current, past);
        move('bounce');
      } else if (state.small !== before) move('follow');
    };
    scroller.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      scroller.removeEventListener('scroll', onScroll);
      window.cancelAnimationFrame(frame.current);
      frame.current = 0;
      drawnAt.current = 0;
    };
  }, [move]);

  return { expand };
}
