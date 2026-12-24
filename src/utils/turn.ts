import { EASE_MOVE, prefersReducedMotion } from './motion';

export interface Spot {
  x: number;
  y: number;
}
/** How a card looked just before its content was replaced. */
export interface Before {
  height: number;
  /** What it showed, as a picture that nothing can be done with. */
  ghost: HTMLElement | null;
}

const TIME = 280;
/** How small the detail starts, and how far what it covers steps forward. */
const SMALL = 0.86;
const NEAR = 1.05;

/** Taken before the change. Null where nothing moves. */
export function lookNow(box: HTMLElement | null, content?: HTMLElement | null): Before | null {
  if (!box || prefersReducedMotion() || typeof box.animate !== 'function') return null;
  let ghost: HTMLElement | null = null;
  if (content) {
    ghost = content.cloneNode(true) as HTMLElement;
    ghost.setAttribute('aria-hidden', 'true');
    ghost.inert = true;
    ghost.removeAttribute('tabindex');
    for (const each of ghost.querySelectorAll('[data-testid]')) each.removeAttribute('data-testid');
    // Scrolled lists stay where they were.
    const [from, to] = [content.querySelectorAll('.category-bars, .chart__table-wrap'), ghost.querySelectorAll<HTMLElement>('.category-bars, .chart__table-wrap')];
    from.forEach((each, index) => to[index]?.setAttribute('data-left', String(each.scrollLeft)));
  }
  return { height: box.offsetHeight, ghost };
}

/** The card glides to the height of what it shows now. */
export function glideHeight(box: HTMLElement, before: Before): void {
  const height = box.offsetHeight;
  if (Math.abs(height - before.height) < 2) return;
  // Nothing hangs out below the card on the way. To the sides it may.
  box.style.overflowY = 'clip';
  const gliding = box.animate([{ height: `${before.height}px` }, { height: `${height}px` }], { duration: TIME, easing: EASE_MOVE });
  gliding.onfinish = gliding.oncancel = () => box.style.removeProperty('overflow-y');
}

/** The detail grows out of the bar or row tapped, over what was there. Going back, it shrinks into it again. */
export function turnFrom(box: HTMLElement, content: HTMLElement, before: Before, spot: Spot, goingBack: boolean): void {
  glideHeight(box, before);
  const origin = `${spot.x}px ${spot.y}px`;
  const play = (element: HTMLElement, frames: Keyframe[]) => {
    element.style.transformOrigin = origin;
    return element.animate(frames, { duration: TIME, easing: EASE_MOVE, fill: 'backwards' });
  };
  play(content, [{ opacity: 0, transform: `scale(${goingBack ? NEAR : SMALL})` }, { opacity: 1, transform: 'none' }]);
  const { ghost } = before;
  if (!ghost) return;
  ghost.classList.add('chart-ghost');
  box.append(ghost);
  for (const each of ghost.querySelectorAll('[data-left]')) each.scrollLeft = Number(each.getAttribute('data-left'));
  const leaving = play(ghost, [
    { opacity: 1, transform: 'none' },
    { opacity: 0, offset: 0.6 },
    { opacity: 0, transform: `scale(${goingBack ? SMALL : NEAR})` },
  ]);
  leaving.onfinish = leaving.oncancel = () => ghost.remove();
}
