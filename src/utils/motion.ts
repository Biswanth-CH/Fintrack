/** Shared motion helpers. One place decides whether movement is allowed. */

export function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined') return true;
  return document.documentElement.dataset.motion === 'off' || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches === true;
}

/** Everything starts fast and stops softly, for 200 to 300 ms (the same curves as styles/tokens.css). */
export const EASE_OUT = 'cubic-bezier(0.2, 0.8, 0.2, 1)';
export const EASE_MOVE = 'cubic-bezier(0.25, 0.8, 0.25, 1)';
export const SETTLE = 'cubic-bezier(0.22, 1, 0.36, 1)';

/**
 * Rubber band: the further past the edge the finger goes, the less the page follows.
 * `pull` px of finger travel on a surface `size` px tall gives the page offset (px).
 */
export function rubberBand(pull: number, size: number, stiffness = 0.42): number {
  if (pull === 0 || size <= 0) return 0;
  const distance = Math.abs(pull);
  return Math.sign(pull) * (1 - 1 / ((distance * stiffness) / size + 1)) * size * 0.6;
}

/**
 * How a swiped row feels. It has some weight: a flick only counts once the row really moved, and past its end
 * it gives a little and holds back. How long it takes to settle is --swipe-settle in styles/tokens.css.
 */
export const SWIPE = {
  /** px per ms from which letting go is a flick. */
  flick: 0.55,
  /** The share of the way a flick must have moved the row by itself. */
  flickFrom: 0.3,
  /** How far it can be pulled past its end, in px. */
  give: 14,
};

/** Where a swiped row rests after the finger lifts: open (−width) or closed (0). */
export function swipeRest(offset: number, velocity: number, width: number): number {
  if (velocity < -SWIPE.flick && offset < -width * SWIPE.flickFrom) return -width;
  if (velocity > SWIPE.flick && offset > -width * (1 - SWIPE.flickFrom)) return 0;
  return offset < -width / 2 ? -width : 0;
}

/** Moves one item of a list (drag and drop, keyboard reorder). */
export function moveItem<T>(items: readonly T[], from: number, to: number): T[] {
  const next = [...items];
  const [item] = next.splice(from, 1);
  if (item === undefined) return next;
  next.splice(Math.max(0, Math.min(next.length, to)), 0, item);
  return next;
}
