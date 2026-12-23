import { SCROLLER_ID } from '../hooks/useScrollShell';
import { EASE_MOVE, prefersReducedMotion } from '../utils/motion';

/**
 * Switching login restarts the app, and still looks like one movement: the page of the login that leaves
 * is put aside as a still picture, index.html lays it back over the restarted app before anything is drawn,
 * and once the new login's screen is there the two slide by together. The tab bar stays where it is.
 * The picture is made of this page's own elements and is deleted the moment it is read (index.html).
 */
const KEY = 'fintrack-leaving'; // also in index.html
const SLIDE_MS = 300;

/** The colours in use, so the page that leaves keeps them when the new login has others. */
function colours(): string {
  const names = new Set<string>();
  for (const sheet of document.styleSheets) {
    try {
      for (const rule of sheet.cssRules) if (rule instanceof CSSStyleRule && /^(:root|html)/.test(rule.selectorText)) for (const name of rule.style) if (name.startsWith('--')) names.add(name);
    } catch {
      // Another site's stylesheet can't be read, and has none of ours.
    }
  }
  const now = getComputedStyle(document.documentElement);
  return [...names].map((name) => `${name}:${now.getPropertyValue(name)}`).join(';');
}

function still(element: Element | null): string {
  if (!element) return '';
  const copy = element.cloneNode(true) as Element;
  for (const each of [copy, ...copy.querySelectorAll('*')]) {
    each.removeAttribute('data-testid');
    if (!(each instanceof SVGElement)) each.removeAttribute('id');
  }
  return copy.outerHTML;
}

/** Just before the restart. Without room for it, or with reduced motion, the new login simply appears. */
export function keepLeavingPage(): void {
  if (prefersReducedMotion()) return;
  try {
    const page = document.getElementById(SCROLLER_ID);
    if (page) window.sessionStorage.setItem(KEY, JSON.stringify({ at: Date.now(), page: still(page), nav: still(document.querySelector('.bottom-nav')), top: page.scrollTop, colours: colours() }));
  } catch {
    // Storage full or blocked.
  }
}

let sliding = false;

/** The new login's screen is drawn: the old page leaves to the left while it comes in from the right. */
export function slideInLogin(): void {
  const leaving = document.getElementById('leaving');
  if (!leaving || sliding) return;
  sliding = true;
  const old = leaving.querySelector('.leaving__page');
  const arriving = document.querySelectorAll('#root .app-scroll, #root > main, .app-lock');
  const timing: KeyframeAnimationOptions = { duration: SLIDE_MS, easing: EASE_MOVE };
  delete document.documentElement.dataset.arriving; // shows the app, and with it the real tab bar
  leaving.querySelector('.bottom-nav')?.remove();
  arriving.forEach((each) => each.animate([{ transform: 'translateX(100%)' }, { transform: 'none' }], timing));
  const out = old?.animate([{ transform: 'none' }, { transform: 'translateX(-100%)' }], { ...timing, fill: 'forwards' });
  const done = () => leaving.remove();
  if (out) out.onfinish = out.oncancel = done;
  else done();
}
