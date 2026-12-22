import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react';
import { EyeOff } from 'lucide-react';
import { SCROLLER_ID } from '../../hooks/useScrollShell';
import { haptic } from '../../utils/haptics';
import { EASE_IN_OUT, moveItem, prefersReducedMotion } from '../../utils/motion';

export interface SortableCard {
  id: string;
  title: string;
  content: ReactNode;
  /** Takes half the row (outside edit mode). */
  half?: boolean;
}

interface SortableCardsProps {
  cards: readonly SortableCard[];
  editing: boolean;
  onReorder: (ids: string[]) => void;
  onHide?: (id: string) => void;
  className?: string;
  /** `card`: a titled bar above each card. `row`: just the handle in front of a list row. */
  variant?: 'card' | 'row';
}

/** Distance from the screen edge (px) where a dragged card starts scrolling the page. */
const SCROLL_EDGE = 90;

interface Drag {
  id: string;
  pointerId: number;
  startY: number;
  startScroll: number;
  y: number;
  /** Tops and heights of every card when the drag began (page coordinates). */
  boxes: { id: string; top: number; height: number }[];
  from: number;
  to: number;
}

/**
 * Cards that can be rearranged and hidden. Normal use: just the cards. While editing, each card gets
 * a header with a four-dot handle and a hide button, and its contents stop reacting to taps. Only the
 * handle starts a drag (`touch-action: none` there), so scrolling the page still works everywhere
 * else. Arrow keys on the handle move the card too.
 */
export function SortableCards({ cards, editing, onReorder, onHide, className = '', variant = 'card' }: SortableCardsProps) {
  const nodes = useRef(new Map<string, HTMLElement>());
  const drag = useRef<Drag | null>(null);
  const frame = useRef(0);
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [announcement, setAnnouncement] = useState('');
  const ids = cards.map((card) => card.id);

  // Cards glide to their new places after a keyboard move, a hide or a restore.
  const tops = useRef(new Map<string, number>());
  const settled = useRef<string | null>(null);
  const order = ids.join('|');
  useLayoutEffect(() => {
    const before = tops.current;
    const after = new Map<string, number>();
    for (const [id, node] of nodes.current) after.set(id, node.offsetTop);
    tops.current = after;
    if (!editing || prefersReducedMotion()) return;
    for (const [id, top] of after) {
      const old = before.get(id);
      const node = nodes.current.get(id);
      if (old === undefined || old === top || !node || settled.current !== null || typeof node.animate !== 'function') continue;
      node.animate([{ transform: `translate3d(0, ${old - top}px, 0)` }, { transform: 'none' }], { duration: 260, easing: EASE_IN_OUT });
    }
    settled.current = null;
  }, [order, editing]);

  useEffect(() => () => window.cancelAnimationFrame(frame.current), []);

  const scroller = () => document.getElementById(SCROLLER_ID);

  const paint = () => {
    frame.current = 0;
    const state = drag.current;
    if (!state) return;
    const page = scroller();
    if (page) {
      const past = state.y < SCROLL_EDGE ? state.y - SCROLL_EDGE : state.y > window.innerHeight - SCROLL_EDGE - 60 ? state.y - (window.innerHeight - SCROLL_EDGE - 60) : 0;
      if (past !== 0) {
        page.scrollTop += Math.max(-14, Math.min(14, past * 0.16));
        frame.current = window.requestAnimationFrame(paint);
      }
    }
    const moved = state.y - state.startY + ((page?.scrollTop ?? 0) - state.startScroll);
    const mine = state.boxes[state.from];
    if (!mine) return;
    const centre = mine.top + mine.height / 2 + moved;
    let to = 0;
    state.boxes.forEach((box, index) => {
      if (index !== state.from && centre > box.top + box.height / 2) to += 1;
    });
    if (to !== state.to) {
      state.to = to;
      haptic('tap');
    }
    const gap = state.boxes.length > 1 ? Math.max(0, (state.boxes[1]?.top ?? 0) - ((state.boxes[0]?.top ?? 0) + (state.boxes[0]?.height ?? 0))) : 0;
    state.boxes.forEach((box, index) => {
      const node = nodes.current.get(box.id);
      if (!node) return;
      if (index === state.from) node.style.transform = `translate3d(0, ${moved}px, 0) scale(1.02)`;
      else {
        const shift = index > state.from && index <= to ? -(mine.height + gap) : index < state.from && index >= to ? mine.height + gap : 0;
        node.style.transform = shift === 0 ? '' : `translate3d(0, ${shift}px, 0)`;
      }
    });
  };

  const onPointerDown = (id: string) => (event: ReactPointerEvent<HTMLButtonElement>) => {
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    const boxes = ids.map((each) => {
      const node = nodes.current.get(each);
      return { id: each, top: node?.offsetTop ?? 0, height: node?.offsetHeight ?? 0 };
    });
    const from = ids.indexOf(id);
    drag.current = { id, pointerId: event.pointerId, startY: event.clientY, startScroll: scroller()?.scrollTop ?? 0, y: event.clientY, boxes, from, to: from };
    try {
      event.currentTarget.setPointerCapture(event.pointerId);
    } catch {
      // Pointer already gone.
    }
    haptic('tap');
    setDraggingId(id);
  };
  const onPointerMove = (event: ReactPointerEvent<HTMLButtonElement>) => {
    if (drag.current?.pointerId !== event.pointerId) return;
    drag.current.y = event.clientY;
    if (!frame.current) frame.current = window.requestAnimationFrame(paint);
  };
  const onPointerEnd = (event: ReactPointerEvent<HTMLButtonElement>) => {
    const state = drag.current;
    if (!state || state.pointerId !== event.pointerId) return;
    drag.current = null;
    window.cancelAnimationFrame(frame.current);
    frame.current = 0;
    const node = nodes.current.get(state.id);
    const before = node?.getBoundingClientRect().top ?? 0;
    for (const each of nodes.current.values()) each.style.transform = '';
    setDraggingId(null);
    const commit = event.type !== 'pointercancel' && state.to !== state.from;
    if (commit) {
      settled.current = state.id;
      onReorder(moveItem(ids, state.from, state.to));
    }
    // The dropped card settles from under the finger into its slot.
    window.requestAnimationFrame(() => {
      if (!node?.isConnected || prefersReducedMotion() || typeof node.animate !== 'function') return;
      const delta = before - node.getBoundingClientRect().top;
      if (Math.abs(delta) > 1) node.animate([{ transform: `translate3d(0, ${delta}px, 0) scale(1.02)` }, { transform: 'none' }], { duration: 240, easing: EASE_IN_OUT });
    });
  };
  const onKeyDown = (index: number, title: string) => (event: KeyboardEvent<HTMLButtonElement>) => {
    const to = event.key === 'ArrowUp' ? index - 1 : event.key === 'ArrowDown' ? index + 1 : -1;
    if (to < 0 || to >= ids.length) return;
    event.preventDefault();
    onReorder(moveItem(ids, index, to));
    setAnnouncement(`${title} moved to position ${to + 1} of ${ids.length}`);
  };

  const handle = (card: SortableCard, index: number) => (
    <button
      type="button"
      className="sortable__handle"
      data-gesture=""
      aria-label={`Move ${card.title}. Drag, or use the up and down arrow keys.`}
      onPointerDown={onPointerDown(card.id)}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerEnd}
      onPointerCancel={onPointerEnd}
      onKeyDown={onKeyDown(index, card.title)}
      data-testid={`drag-${card.id}`}
    >
      <FourDots />
    </button>
  );

  return (
    <div className={`sortable sortable--${variant} ${className}${editing ? ' is-editing' : cards.some((card) => card.half) ? ' sortable--paired' : ''}`} data-testid="sortable-cards">
      {cards.map((card, index) => (
        <div
          key={card.id}
          ref={(node) => {
            if (node) nodes.current.set(card.id, node);
            else nodes.current.delete(card.id);
          }}
          className={`sortable__item${card.half && !editing ? ' is-half' : ''}${draggingId === card.id ? ' is-dragging' : ''}${draggingId && draggingId !== card.id ? ' is-shifting' : ''}`}
          data-card={card.id}
        >
          {editing && variant === 'row' && handle(card, index)}
          {editing && variant === 'card' && (
            <div className="sortable__bar">
              {handle(card, index)}
              <span className="sortable__title">{card.title}</span>
              {onHide && (
                <button type="button" className="button button--ghost button--small" onClick={() => onHide(card.id)} data-testid={`hide-${card.id}`}>
                  <EyeOff size={16} aria-hidden="true" /> Hide
                </button>
              )}
            </div>
          )}
          <div className="sortable__content" {...((editing ? { inert: '' } : {}) as object)}>
            {card.content}
          </div>
        </div>
      ))}
      <span className="visually-hidden" role="status">
        {announcement}
      </span>
    </div>
  );
}

/** The four-dot grip. */
export function FourDots() {
  return (
    <svg width="20" height="20" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true">
      <circle cx="6.5" cy="6.5" r="2" />
      <circle cx="13.5" cy="6.5" r="2" />
      <circle cx="6.5" cy="13.5" r="2" />
      <circle cx="13.5" cy="13.5" r="2" />
    </svg>
  );
}
