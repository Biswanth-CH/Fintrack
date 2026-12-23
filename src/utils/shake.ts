import { haptic } from './haptics';
import { prefersReducedMotion } from './motion';

const isProblem = (problem: unknown): boolean => (typeof problem === 'object' && problem !== null ? Object.values(problem).some(Boolean) : Boolean(problem));

/**
 * What a form does when it can't be saved: one short shake of the open dialog, or of the page under the
 * fixed bars. Returns the problem, so it wraps the message being shown: `setError(refuse('…'))`.
 * Nothing wrong (null, {}) means no shake. With reduced motion only the message appears.
 */
export function refuse<T>(problem: T): T {
  if (!isProblem(problem)) return problem;
  haptic('warning');
  if (typeof document === 'undefined' || prefersReducedMotion()) return problem;
  const screens = [...document.querySelectorAll<HTMLElement>('.modal')];
  if (screens.length === 0) screens.push(...[...document.querySelectorAll<HTMLElement>('.app-scroll .page')].filter((page) => page.offsetParent !== null).slice(0, 1));
  // `translate` leaves the dialog's own opening transform alone.
  screens[screens.length - 1]?.animate?.(
    [0, -9, 8, -6, 4, -2, 0].map((x) => ({ translate: `${x}px 0` })),
    { id: 'shake', duration: 300, easing: 'ease-out' },
  );
  return problem;
}
