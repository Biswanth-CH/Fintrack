import { useEffect, useLayoutEffect, useRef, type RefObject } from 'react';
import { prefersReducedMotion, rubberBand, SETTLE } from '../utils/motion';

/** The signed-in app scrolls inside this element, never the document (see `.app-scroll`). */
export const SCROLLER_ID = 'app-scroll';

export function scrollAppToTop(behavior: ScrollBehavior = 'smooth'): void {
  document.getElementById(SCROLLER_ID)?.scrollTo({ top: 0, behavior: prefersReducedMotion() ? 'auto' : behavior });
}

/** How long a returned-to page may keep growing (cached data, lazy code) while its scroll is put back. */
const RESTORE_WINDOW_MS = 1200;

/** Opening a page starts at its top; going back returns to where that page was left. */
export function useScrollMemory(scroller: RefObject<HTMLElement>, pageKey: string, restore: boolean): void {
  const positions = useRef(new Map<string, number>());
  const key = useRef(pageKey);

  useEffect(() => {
    const element = scroller.current;
    if (!element) return undefined;
    const remember = () => positions.current.set(key.current, element.scrollTop);
    element.addEventListener('scroll', remember, { passive: true });
    return () => element.removeEventListener('scroll', remember);
  }, [scroller]);

  useLayoutEffect(() => {
    const element = scroller.current;
    if (!element || key.current === pageKey) return undefined;
    key.current = pageKey;
    const target = restore ? (positions.current.get(pageKey) ?? 0) : 0;
    element.scrollTop = target;
    if (target === 0 || Math.abs(element.scrollTop - target) < 2) return undefined;
    // The page is still shorter than it was: follow its growth until the spot exists again.
    const content = element.firstElementChild;
    if (!content || typeof ResizeObserver === 'undefined') return undefined;
    const stop = () => {
      observer.disconnect();
      window.clearTimeout(timer);
      element.removeEventListener('pointerdown', stop);
      element.removeEventListener('wheel', stop);
    };
    const observer = new ResizeObserver(() => {
      element.scrollTop = target;
      if (Math.abs(element.scrollTop - target) < 2) stop();
    });
    const timer = window.setTimeout(stop, RESTORE_WINDOW_MS);
    element.addEventListener('pointerdown', stop, { passive: true });
    element.addEventListener('wheel', stop, { passive: true });
    observer.observe(content);
    return stop;
  }, [scroller, pageKey, restore]);
}

/**
 * Rubber-band overscroll: pulling past the top or bottom stretches the page with resistance and it
 * settles back on release. Listeners are passive, so normal scrolling is never delayed; the pull
 * only counts once the page is already at its edge and the finger is moving vertically.
 */
export function useRubberBand(scroller: RefObject<HTMLElement>, content: RefObject<HTMLElement>): void {
  useEffect(() => {
    const element = scroller.current;
    if (!element) return undefined;
    let startX = 0;
    let startY = 0;
    let edgeY: number | null = null;
    let axis: 'x' | 'y' | null = null;
    let offset = 0;
    let frame = 0;
    let release: Animation | null = null;

    const paint = () => {
      frame = 0;
      if (content.current) content.current.style.transform = offset === 0 ? '' : `translate3d(0, ${offset.toFixed(1)}px, 0)`;
    };
    const queue = () => {
      if (!frame) frame = window.requestAnimationFrame(paint);
    };
    const onStart = (event: TouchEvent) => {
      const touch = event.touches[0];
      const target = event.target as Element | null;
      axis = null;
      edgeY = null;
      if (!touch || event.touches.length > 1 || prefersReducedMotion() || target?.closest('[data-gesture], input, textarea, select')) {
        axis = 'x'; // someone else's gesture
        return;
      }
      release?.cancel();
      startX = touch.clientX;
      startY = touch.clientY;
    };
    const onMove = (event: TouchEvent) => {
      const touch = event.touches[0];
      if (!touch || axis === 'x') return;
      const dx = touch.clientX - startX;
      const dy = touch.clientY - startY;
      if (axis === null) {
        if (Math.hypot(dx, dy) < 8) return;
        axis = Math.abs(dx) > Math.abs(dy) ? 'x' : 'y';
        if (axis === 'x') return;
      }
      const atTop = element.scrollTop <= 0;
      const atBottom = element.scrollTop + element.clientHeight >= element.scrollHeight - 1;
      const pullingDown = edgeY === null ? dy > 0 : touch.clientY > edgeY;
      if ((atTop && pullingDown) || (atBottom && !pullingDown)) {
        if (edgeY === null) edgeY = touch.clientY;
        offset = rubberBand(touch.clientY - edgeY, element.clientHeight);
        queue();
      } else if (offset !== 0 || edgeY !== null) {
        edgeY = null;
        offset = 0;
        queue();
      }
    };
    const onEnd = () => {
      axis = null;
      edgeY = null;
      const from = offset;
      offset = 0;
      if (from === 0) return;
      queue();
      const node = content.current;
      if (node && typeof node.animate === 'function') {
        release = node.animate([{ transform: `translate3d(0, ${from}px, 0)` }, { transform: 'translate3d(0, 0, 0)' }], { duration: 300, easing: SETTLE });
      }
    };
    element.addEventListener('touchstart', onStart, { passive: true });
    element.addEventListener('touchmove', onMove, { passive: true });
    element.addEventListener('touchend', onEnd, { passive: true });
    element.addEventListener('touchcancel', onEnd, { passive: true });
    return () => {
      window.cancelAnimationFrame(frame);
      element.removeEventListener('touchstart', onStart);
      element.removeEventListener('touchmove', onMove);
      element.removeEventListener('touchend', onEnd);
      element.removeEventListener('touchcancel', onEnd);
    };
  }, [scroller, content]);
}

/**
 * Publishes the on-screen keyboard's height as `--keyboard-inset` and `data-keyboard="open"` on
 * <html>, so fixed form footers sit on top of it while the tab bar stays where it was (behind it).
 */
export function useKeyboardInset(): void {
  useEffect(() => {
    const viewport = window.visualViewport;
    const root = document.documentElement;
    if (!viewport) return undefined;
    const sync = () => {
      const active = document.activeElement;
      const typing = active instanceof HTMLElement && active.matches('input, textarea, select, [contenteditable="true"]');
      const inset = viewport.scale > 1.01 ? 0 : Math.max(0, Math.round(window.innerHeight - viewport.height - viewport.offsetTop));
      const open = typing && inset > 120;
      root.style.setProperty('--keyboard-inset', `${open ? inset : 0}px`);
      if (open === (root.dataset.keyboard === 'open')) return;
      if (open) {
        root.dataset.keyboard = 'open';
        // The field must end up between the header and the raised footer.
        window.requestAnimationFrame(() => active?.scrollIntoView({ block: 'center', behavior: 'auto' }));
      } else delete root.dataset.keyboard;
    };
    viewport.addEventListener('resize', sync);
    viewport.addEventListener('scroll', sync);
    window.addEventListener('focusout', sync);
    return () => {
      viewport.removeEventListener('resize', sync);
      viewport.removeEventListener('scroll', sync);
      window.removeEventListener('focusout', sync);
      root.style.removeProperty('--keyboard-inset');
      delete root.dataset.keyboard;
    };
  }, []);
}

/**
 * The document itself never scrolls, but iOS can still leave it shifted (after the keyboard, a rotation
 * or coming back to the app), and then everything fixed to the screen, the tab bar first, sits too high
 * until it is dragged. This puts it back at once.
 */
export function useScreenInPlace(): void {
  useEffect(() => {
    const viewport = window.visualViewport;
    const timers = new Set<number>();
    const settle = () => {
      const active = document.activeElement;
      const typing = active instanceof HTMLElement && active.matches('input, textarea, select, [contenteditable="true"]');
      if (typing || (viewport && viewport.scale > 1.01)) return;
      if (window.scrollX !== 0 || window.scrollY !== 0 || document.body.scrollTop !== 0 || (viewport?.offsetTop ?? 0) > 0) {
        document.body.scrollTop = 0;
        window.scrollTo(0, 0);
      }
    };
    // Again once the keyboard or the rotation has finished moving.
    const settleSoon = () => {
      settle();
      for (const delay of [80, 400]) {
        const timer = window.setTimeout(() => {
          timers.delete(timer);
          settle();
        }, delay);
        timers.add(timer);
      }
    };
    const targets = [
      [window, 'scroll'],
      [window, 'focusout'],
      [window, 'pageshow'],
      [window, 'orientationchange'],
      [document, 'visibilitychange'],
      ...(viewport ? ([[viewport, 'resize'], [viewport, 'scroll']] as const) : []),
    ] as const;
    targets.forEach(([target, name]) => target.addEventListener(name, settleSoon));
    settleSoon();
    return () => {
      targets.forEach(([target, name]) => target.removeEventListener(name, settleSoon));
      timers.forEach((timer) => window.clearTimeout(timer));
    };
  }, []);
}
