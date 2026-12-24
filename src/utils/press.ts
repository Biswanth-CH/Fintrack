import { EASE_OUT, prefersReducedMotion } from './motion';

/** Where and when the finger last went down, so a dialog can grow out of what opened it. */
let last = { x: 0, y: 0, at: -Infinity };
const RECENT_MS = 1000;

export function lastTap(now = performance.now()): { x: number; y: number } | null {
  return now - last.at < RECENT_MS ? { x: last.x, y: last.y } : null;
}

const PRESSABLE = 'button, a[href], [role="button"], [role="option"], label.stars__star, summary';
/** Things that move by themselves while touched. */
const OWN_MOTION = '.bottom-nav, .is-openable, .is-editing, .carousel, input, .swipe-row__action, .settings-row .picker, [data-no-press]';
const SPRING = 'cubic-bezier(0.32, 1.6, 0.5, 1)';
/** A finger that is about to scroll is not a press. */
const SCROLL_WAIT_MS = 40;

/** Small things give more than large ones, so both move by about the same distance. */
export const pressScale = (width: number): number => Math.min(0.985, Math.max(0.92, 1 - 7 / Math.max(1, width)));

function pressed(target: EventTarget | null): HTMLElement | null {
  if (!(target instanceof Element) || target.closest(OWN_MOTION)) return null;
  const found = target.closest<HTMLElement>(PRESSABLE);
  if (!found || found.matches(':disabled, [aria-disabled="true"]')) return null;
  // A card opened by the link stretched over it goes down as a whole.
  return found.matches('.card-link') ? found.closest<HTMLElement>('.card') : found;
}

/**
 * Every button gives a little under the finger and springs back. One listener for the whole app, on the
 * separate `scale` property, so it never disturbs a button's own transform or transitions.
 */
export function startPressFeedback(): void {
  let release: ((tapped: boolean) => void) | null = null;
  const end = (tapped: boolean) => {
    release?.(tapped);
    release = null;
  };
  document.addEventListener(
    'pointerdown',
    (event) => {
      last = { x: event.clientX, y: event.clientY, at: performance.now() };
      end(false);
      if (event.button !== 0 || prefersReducedMotion()) return;
      const node = pressed(event.target);
      if (!node?.animate) return;
      const small = String(pressScale(node.offsetWidth));
      let down: Animation | null = null;
      const press = () => {
        down = node.animate([{ scale: '1' }, { scale: small }], { duration: 100, easing: EASE_OUT, fill: 'forwards' });
      };
      const timer = window.setTimeout(press, event.pointerType === 'touch' ? SCROLL_WAIT_MS : 0);
      release = (tapped) => {
        window.clearTimeout(timer);
        if (!down && !tapped) return;
        const from = down ? getComputedStyle(node).scale : small;
        down?.cancel();
        node.animate([{ scale: from === 'none' ? '1' : from }, { scale: '1' }], { duration: 240, easing: SPRING });
      };
    },
    { capture: true, passive: true },
  );
  document.addEventListener('pointerup', () => end(true), { capture: true, passive: true });
  document.addEventListener('pointercancel', () => end(false), { capture: true, passive: true });
}
