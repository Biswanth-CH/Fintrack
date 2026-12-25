import { useLayoutEffect, useRef, type RefObject } from 'react';
import { EASE_MOVE, prefersReducedMotion } from '../utils/motion';

/**
 * Shared-element card morph. A list card and its detail page's hero use the same key, e.g.
 * `card:<id>`. When one unmounts and the other mounts in its place, a panel travels from the old one's
 * place and size to the new one's: the card opens into its page, and closes back into the list. Nothing waits for it: the page underneath is
 * already live and tappable.
 */

interface Departure {
  rect: DOMRect;
  radius: string;
  ghost: HTMLElement;
  at: number;
  page: string;
}

const pageOf = (node: HTMLElement): string => node.closest<HTMLElement>('.page-transition')?.dataset.page ?? '';

const departures = new Map<string, Departure>();
/** A page's code or data may arrive a moment after the tap; later than this it is not the same gesture. */
const MATCH_WINDOW_MS = 900;
const DURATION_MS = 300;

function onScreen(rect: DOMRect): boolean {
  return rect.width > 0 && rect.height > 0 && rect.bottom > 0 && rect.top < window.innerHeight;
}

function depart(key: string, node: HTMLElement): void {
  if (prefersReducedMotion()) return;
  const rect = node.getBoundingClientRect();
  if (!onScreen(rect)) return;
  const ghost = node.cloneNode(true) as HTMLElement;
  ghost.querySelectorAll('[id], [data-testid]').forEach((element) => {
    element.removeAttribute('id');
    element.removeAttribute('data-testid');
  });
  ghost.removeAttribute('data-testid');
  const now = performance.now();
  const page = pageOf(node);
  // Only the page just left counts: older ones belong to an earlier tap.
  for (const [other, value] of departures) if (now - value.at > MATCH_WINDOW_MS || value.page !== page) departures.delete(other);
  departures.set(key, { rect, radius: getComputedStyle(node).borderRadius, ghost, at: now, page });
}

function arrive(key: string, node: HTMLElement): void {
  const from = departures.get(key);
  if (!from) return;
  departures.delete(key);
  // Home, away and quickly Home again: the page meets its own cards. That is no morph, and marking it as
  // one would switch off the cards' entrance.
  if (from.page === pageOf(node)) return;
  // The phone's own swipe back has already shown the way.
  if (node.closest('.page-transition[data-still]')) return;
  if (performance.now() - from.at > MATCH_WINDOW_MS || prefersReducedMotion() || typeof node.animate !== 'function') return;
  // Measure where the card will rest, without the page's own entrance offset.
  const page = node.closest<HTMLElement>('.page-transition');
  if (page) page.dataset.morph = '';
  const to = node.getBoundingClientRect();
  if (!onScreen(to)) {
    if (page) delete page.dataset.morph;
    return;
  }
  // Same place, same size: nothing to show (also what a development double-mount looks like).
  if (Math.abs(to.top - from.rect.top) + Math.abs(to.left - from.rect.left) + Math.abs(to.width - from.rect.width) + Math.abs(to.height - from.rect.height) < 4) return;

  // The panel is one solid surface that travels and changes size. The old content fades out inside it
  // at its own size (never stretched); the real card takes over once the panel is nearly in place.
  const { ghost } = from;
  const panel = document.createElement('div');
  panel.className = 'morph-panel';
  panel.setAttribute('aria-hidden', 'true');
  panel.setAttribute('inert', '');
  Object.assign(ghost.style, { width: `${from.rect.width}px`, height: `${from.rect.height}px` });
  panel.appendChild(ghost);
  document.body.appendChild(panel);
  const place = (rect: DOMRect, radius: string) => ({ top: `${rect.top}px`, left: `${rect.left}px`, width: `${rect.width}px`, height: `${rect.height}px`, borderRadius: radius });
  ghost.animate([{ opacity: 1 }, { opacity: 0, offset: 0.4 }, { opacity: 0 }], { duration: DURATION_MS, fill: 'forwards' });
  node.animate([{ opacity: 0 }, { opacity: 0, offset: 0.25 }, { opacity: 1, offset: 0.7 }, { opacity: 1 }], DURATION_MS);
  panel.animate([{ opacity: 1 }, { opacity: 1, offset: 0.4 }, { opacity: 0, offset: 0.85 }, { opacity: 0 }], { duration: DURATION_MS, fill: 'forwards' });
  const travel = panel.animate([place(from.rect, parseFloat(from.radius) > 0 ? from.radius : '8px'), place(to, getComputedStyle(node).borderRadius)], { duration: DURATION_MS, easing: EASE_MOVE, fill: 'forwards' });
  const remove = () => panel.remove();
  travel.onfinish = remove;
  travel.oncancel = remove;
}

export function useCardMorph<T extends HTMLElement = HTMLElement>(key: string | null): RefObject<T> {
  const ref = useRef<T>(null);
  useLayoutEffect(() => {
    const node = ref.current;
    if (!node || key === null) return undefined;
    arrive(key, node);
    // Layout cleanups run while the old page is still in the document, so its place can be measured.
    return () => depart(key, node);
  }, [key]);
  return ref;
}
