import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react';
import { Minus } from 'lucide-react';
import { SCROLLER_ID } from '../../hooks/useScrollShell';
import { haptic } from '../../utils/haptics';
import { EASE_MOVE, moveItem, prefersReducedMotion } from '../../utils/motion';

export interface EditableCard {
  id: string;
  title: string;
  content: ReactNode;
  /** May share a row with the next card when that one may too. Alone, it takes the full width. */
  half?: boolean;
}

/** Distance from the screen edge (px) where a dragged card starts scrolling the page. */
const SCROLL_EDGE = 90;
/** A finger holds this long to pick a card up; sooner, it scrolls the page. */
const HOLD_MS = 180;
const SLOP = 8;
/** After cards change places they stay put this long, so a card at a boundary doesn't flicker. */
const REST_MS = 160;

interface Drag {
  id: string;
  pointerId: number;
  active: boolean;
  startX: number;
  startY: number;
  x: number;
  y: number;
  /** Where the card was taken from, and the page's scroll then. */
  left: number;
  top: number;
  scroll: number;
  changedAt: number;
}

/** Which cards really sit next to a partner. */
export function pairedIds(cards: readonly Pick<EditableCard, 'id' | 'half'>[]): Set<string> {
  const paired = new Set<string>();
  let partner = false;
  cards.forEach((card, index) => {
    const second = partner;
    partner = !second && card.half === true && cards[index + 1]?.half === true;
    if (second || partner) paired.add(card.id);
  });
  return paired;
}

/**
 * A screen's cards. While editing they work like an iPhone home screen: every card shakes, the minus
 * hides it, and holding a card picks it up while the others make room. A mouse picks up at once; the
 * arrow keys move the focused card. Swiping still scrolls the page.
 */
export function EditableCards({ cards, editing, onReorder, onHide }: { cards: readonly EditableCard[]; editing: boolean; onReorder: (ids: string[]) => void; onHide: (id: string) => void }) {
  const root = useRef<HTMLDivElement>(null);
  const nodes = useRef(new Map<string, HTMLElement>());
  const drag = useRef<Drag | null>(null);
  const hold = useRef(0);
  const frame = useRef(0);
  const [draggingId, setDraggingId] = useState<string | null>(null);
  /** The order while a card is in the air; saved when it lands. */
  const [live, setLive] = useState<string[] | null>(null);
  const [announcement, setAnnouncement] = useState('');

  const saved = cards.map((card) => card.id);
  const order = live && live.length === saved.length && live.every((id) => saved.includes(id)) ? live : saved;
  const shown = order.map((id) => cards.find((card) => card.id === id)).filter((card): card is EditableCard => card !== undefined);
  const paired = pairedIds(shown);
  const latest = useRef(order);
  latest.current = order;

  const scroller = () => document.getElementById(SCROLLER_ID);

  /** Keeps the card under the finger, wherever its slot is now. */
  const follow = (state: Drag) => {
    const node = nodes.current.get(state.id);
    if (!node) return;
    const scrolled = (scroller()?.scrollTop ?? 0) - state.scroll;
    node.style.transform = `translate3d(${state.left + state.x - state.startX - node.offsetLeft}px, ${state.top + state.y - state.startY + scrolled - node.offsetTop}px, 0)`;
  };

  // The other cards glide to their new places.
  const places = useRef(new Map<string, { left: number; top: number }>());
  const layout = `${order.join('|')}/${[...paired].join('|')}`;
  useLayoutEffect(() => {
    const before = places.current;
    places.current = new Map([...nodes.current].map(([id, node]) => [id, { left: node.offsetLeft, top: node.offsetTop }]));
    const held = drag.current?.active ? drag.current : null;
    if (held) follow(held);
    if (!editing || prefersReducedMotion()) return;
    for (const [id, now] of places.current) {
      const old = before.get(id);
      const node = nodes.current.get(id);
      if (!old || !node || id === held?.id || (old.left === now.left && old.top === now.top) || typeof node.animate !== 'function') continue;
      node.animate([{ transform: `translate3d(${old.left - now.left}px, ${old.top - now.top}px, 0)` }, { transform: 'none' }], { duration: 260, easing: EASE_MOVE });
    }
  }, [layout, editing]);

  // Once a card is picked up, the page must not scroll with the finger. React's own touch listeners can't stop it.
  useEffect(() => {
    const node = root.current;
    if (!editing || !node) return undefined;
    const stop = (event: TouchEvent) => {
      if (drag.current?.active && event.cancelable) event.preventDefault();
    };
    const noMenu = (event: Event) => event.preventDefault();
    node.addEventListener('touchmove', stop, { passive: false });
    node.addEventListener('contextmenu', noMenu);
    return () => {
      node.removeEventListener('touchmove', stop);
      node.removeEventListener('contextmenu', noMenu);
    };
  }, [editing]);

  useEffect(
    () => () => {
      window.clearTimeout(hold.current);
      window.cancelAnimationFrame(frame.current);
    },
    [],
  );

  const paint = () => {
    frame.current = 0;
    const state = drag.current;
    const box = root.current?.getBoundingClientRect();
    if (!state?.active || !box) return;
    const page = scroller();
    const bottom = window.innerHeight - SCROLL_EDGE - 60;
    const past = state.y < SCROLL_EDGE ? state.y - SCROLL_EDGE : state.y > bottom ? state.y - bottom : 0;
    if (page && past !== 0) {
      page.scrollTop += Math.max(-14, Math.min(14, past * 0.16));
      frame.current = window.requestAnimationFrame(paint);
    }
    follow(state);
    if (performance.now() - state.changedAt < REST_MS) {
      if (!frame.current) frame.current = window.requestAnimationFrame(paint);
      return;
    }
    // Every card the finger is past, in reading order, comes before the one in the air.
    const x = state.x - box.left;
    const y = state.y - box.top;
    const from = latest.current.indexOf(state.id);
    let to = 0;
    for (const [index, id] of latest.current.entries()) {
      const node = nodes.current.get(id);
      if (!node || id === state.id) continue;
      const isHalf = node.classList.contains('is-half');
      const below = y > node.offsetTop + node.offsetHeight;
      const beside = y >= node.offsetTop && x > node.offsetLeft + node.offsetWidth * (index > from ? 0.3 : 0.7);
      if (isHalf ? below || beside : y > node.offsetTop + node.offsetHeight / 2) to += 1;
    }
    if (to === from) return;
    state.changedAt = performance.now();
    haptic('tap');
    setLive(moveItem(latest.current, from, to));
  };

  const pickUp = (state: Drag) => {
    const node = nodes.current.get(state.id);
    if (!node) return;
    Object.assign(state, { active: true, startX: state.x, startY: state.y, left: node.offsetLeft, top: node.offsetTop, scroll: scroller()?.scrollTop ?? 0 });
    haptic('tap');
    setLive(latest.current);
    setDraggingId(state.id);
  };

  const onPointerDown = (id: string) => (event: ReactPointerEvent<HTMLButtonElement>) => {
    if ((event.pointerType === 'mouse' && event.button !== 0) || drag.current) return;
    const state: Drag = { id, pointerId: event.pointerId, active: false, startX: event.clientX, startY: event.clientY, x: event.clientX, y: event.clientY, left: 0, top: 0, scroll: 0, changedAt: 0 };
    drag.current = state;
    try {
      event.currentTarget.setPointerCapture(event.pointerId);
    } catch {
      // Pointer already gone.
    }
    if (event.pointerType !== 'mouse') hold.current = window.setTimeout(() => drag.current === state && pickUp(state), HOLD_MS);
  };
  const onPointerMove = (event: ReactPointerEvent<HTMLButtonElement>) => {
    const state = drag.current;
    if (state?.pointerId !== event.pointerId) return;
    state.x = event.clientX;
    state.y = event.clientY;
    if (!state.active) {
      const moved = Math.hypot(state.x - state.startX, state.y - state.startY);
      if (event.pointerType === 'mouse' && moved > 4) pickUp(state);
      else if (event.pointerType !== 'mouse' && moved > SLOP) {
        // A scroll, not a hold.
        window.clearTimeout(hold.current);
        drag.current = null;
      }
      return;
    }
    if (!frame.current) frame.current = window.requestAnimationFrame(paint);
  };
  const onPointerEnd = (event: ReactPointerEvent<HTMLButtonElement>) => {
    const state = drag.current;
    if (!state || state.pointerId !== event.pointerId) return;
    window.clearTimeout(hold.current);
    window.cancelAnimationFrame(frame.current);
    frame.current = 0;
    drag.current = null;
    if (!state.active) return;
    const node = nodes.current.get(state.id);
    const from = node?.style.transform ?? '';
    if (node) node.style.transform = '';
    setDraggingId(null);
    const next = event.type === 'pointercancel' ? saved : latest.current;
    if (next.join('|') !== saved.join('|')) onReorder(next);
    setLive(null);
    // The card settles from under the finger into its slot.
    if (node && from && !prefersReducedMotion() && typeof node.animate === 'function') node.animate([{ transform: from }, { transform: 'none' }], { duration: 240, easing: EASE_MOVE });
  };
  const onKeyDown = (index: number, title: string) => (event: KeyboardEvent<HTMLButtonElement>) => {
    const step = { ArrowUp: -1, ArrowLeft: -1, ArrowDown: 1, ArrowRight: 1 }[event.key];
    if (!step || drag.current) return;
    event.preventDefault();
    const to = index + step;
    if (to < 0 || to >= order.length) return;
    onReorder(moveItem(order, index, to));
    setAnnouncement(`${title} moved to position ${to + 1} of ${order.length}`);
  };

  const hide = (card: EditableCard) => {
    const node = nodes.current.get(card.id);
    setAnnouncement(`${card.title} hidden`);
    if (!node || prefersReducedMotion() || typeof node.animate !== 'function') return onHide(card.id);
    const leaving = node.animate([{ transform: 'none', opacity: 1 }, { transform: 'scale(0.6)', opacity: 0 }], { duration: 200, easing: EASE_MOVE, fill: 'forwards' });
    leaving.onfinish = () => onHide(card.id);
    return undefined;
  };

  return (
    <div ref={root} className={`sortable${editing ? ' is-editing' : ' cascade'}${paired.size > 0 ? ' sortable--paired' : ''}`} data-testid="sortable-cards">
      {shown.map((card, index) => (
        <div
          key={card.id}
          ref={(node) => {
            if (node) nodes.current.set(card.id, node);
            else nodes.current.delete(card.id);
          }}
          className={`sortable__item${paired.has(card.id) ? ' is-half' : ''}${draggingId === card.id ? ' is-dragging' : ''}`}
          data-card={card.id}
        >
          <div className="sortable__content" {...((editing ? { inert: '' } : {}) as object)}>
            {card.content}
          </div>
          {editing && (
            <>
              <button
                type="button"
                className="sortable__grip"
                data-gesture=""
                aria-label={`Move ${card.title}. Hold and drag, or use the arrow keys.`}
                onPointerDown={onPointerDown(card.id)}
                onPointerMove={onPointerMove}
                onPointerUp={onPointerEnd}
                onPointerCancel={onPointerEnd}
                onKeyDown={onKeyDown(index, card.title)}
                data-testid={`drag-${card.id}`}
              />
              <button type="button" className="sortable__hide" aria-label={`Hide ${card.title}`} onClick={() => hide(card)} data-testid={`hide-${card.id}`}>
                <span>
                  <Minus size={16} strokeWidth={3} aria-hidden="true" />
                </span>
              </button>
            </>
          )}
        </div>
      ))}
      <span className="visually-hidden" role="status">
        {announcement}
      </span>
    </div>
  );
}
