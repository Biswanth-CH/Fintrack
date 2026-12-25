import { useLayoutEffect, useRef, type MouseEvent, type PointerEvent, type RefObject } from 'react';
import { dragPlace, placeInDeck, sideRoom, swipeEnd } from '../utils/cardDeck';
import { prefersReducedMotion } from '../utils/motion';

/** How far a finger goes from one card to the next (px). */
const STEP_PX = 190;
const START_PX = 6;
/** The most a card moves, in cards per second. A faster finger is followed calmly instead of at its speed. */
const TOP_SPEED = 4;
/** A calm spring that slows down into place, without wobble: about half a second. */
const PACE = 14;
const STIFFNESS = PACE * PACE;
const DAMPING = 2 * PACE;

interface Drag {
  id: number;
  x: number;
  y: number;
  from: number;
  /** The card in front when the finger came down. */
  start: number;
  /** Where the finger wants the stack. */
  wanted: number;
  moving: boolean;
  lastX: number;
  lastAt: number;
  speed: number;
}

/**
 * Moves a stack of cards. The place of every card follows from one number, the card in front (2.5 is
 * half way from the third to the fourth), written straight to the elements so nothing is drawn by React.
 */
export function useCardDeck(ids: readonly string[], selected: string, onSelect: (id: string) => void): { ref: RefObject<HTMLDivElement>; handlers: Record<string, unknown> } {
  const ref = useRef<HTMLDivElement>(null);
  const size = useRef({ card: 0, room: 0 });
  const at = useRef(-1);
  const goal = useRef(0);
  const frame = useRef(0);
  const drag = useRef<Drag | null>(null);
  const dragged = useRef(false);
  const last = ids.length - 1;
  const index = Math.max(0, ids.indexOf(selected));
  const order = ids.join(',');

  const draw = () => {
    const node = ref.current;
    if (!node) return;
    const first = Math.max(0, 1 - Math.abs(at.current) * 2);
    node.style.setProperty('--first', String(first));
    node.toggleAttribute('data-moved', first === 0);
    node.querySelectorAll<HTMLElement>('[data-card]').forEach((card, i) => {
      const { x, y, scale, turn, content, side, visible, layer } = placeInDeck(i - at.current, size.current);
      card.style.transform = `translate3d(${x}px, ${y}px, 0) rotate(${turn}deg) scale(${scale})`;
      card.style.setProperty('--near', String(content));
      card.style.setProperty('--beside', String(side));
      card.toggleAttribute('data-before', i < at.current);
      card.style.opacity = String(visible);
      card.style.zIndex = String(layer);
      card.style.pointerEvents = visible > 0.5 ? '' : 'none';
    });
  };

  const measure = () => {
    const node = ref.current;
    const card = node?.querySelector<HTMLElement>('[data-card]')?.offsetWidth ?? 0;
    if (!node || !card) return;
    size.current = { card, room: Math.max(0, (node.clientWidth - card) / 2) };
    node.style.setProperty('--side', `${sideRoom(size.current) / 0.9}px`);
    node.style.setProperty('--room', `${size.current.room}px`);
  };

  const settle = (to: number, speed = 0) => {
    window.cancelAnimationFrame(frame.current);
    goal.current = to;
    if (prefersReducedMotion()) {
      at.current = to;
      return draw();
    }
    // A hard flick arrives no faster than the spring can catch, so it never shoots past.
    const most = Math.min(TOP_SPEED, PACE * Math.abs(to - at.current));
    let velocity = Math.min(most, Math.max(-most, speed));
    let before = performance.now();
    const step = (now: number) => {
      // Small fixed steps, so a dropped frame never throws the cards about.
      let left = Math.min(0.05, Math.max(0, now - before) / 1000);
      before = now;
      while (left > 0) {
        const dt = Math.min(left, 0.004);
        velocity += (STIFFNESS * (to - at.current) - DAMPING * velocity) * dt;
        at.current += velocity * dt;
        left -= dt;
      }
      const done = Math.abs(to - at.current) < 0.002 && Math.abs(velocity) < 0.02;
      if (done) at.current = to;
      draw();
      if (!done) frame.current = window.requestAnimationFrame(step);
    };
    frame.current = window.requestAnimationFrame(step);
  };

  /** Follows the finger while it is down. */
  const follow = () => {
    let before = performance.now();
    const step = (now: number) => {
      const mine = drag.current;
      if (!mine?.moving) return;
      const most = (TOP_SPEED * Math.min(50, Math.max(0, now - before))) / 1000;
      before = now;
      const away = mine.wanted - at.current;
      if (away !== 0) {
        at.current += Math.min(most, Math.max(-most, away));
        draw();
      }
      frame.current = window.requestAnimationFrame(step);
    };
    frame.current = window.requestAnimationFrame(step);
  };

  // Another list is shown at once. Another choice, also one made for the person, is picked up.
  useLayoutEffect(() => {
    const node = ref.current;
    if (!node) return undefined;
    const watch = new ResizeObserver(() => {
      measure();
      draw();
    });
    watch.observe(node);
    return () => watch.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const shown = useRef('');
  useLayoutEffect(() => {
    if (shown.current !== order) {
      window.cancelAnimationFrame(frame.current);
      shown.current = order;
      at.current = index;
      goal.current = index;
      measure();
      draw();
    } else if (!drag.current?.moving && goal.current !== index) settle(index);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [order, index]);
  useLayoutEffect(() => () => window.cancelAnimationFrame(frame.current), []);

  const finish = (event: PointerEvent, cancelled: boolean) => {
    const mine = drag.current;
    if (!mine || mine.id !== event.pointerId) return;
    drag.current = null;
    if (!mine.moving) return;
    const speed = cancelled || performance.now() - mine.lastAt > 80 ? 0 : mine.speed;
    const to = swipeEnd(mine.start, mine.wanted, speed, last);
    settle(to, speed);
    const id = ids[to];
    if (id !== undefined && id !== selected) onSelect(id);
  };

  const handlers = {
    onPointerDown: (event: PointerEvent) => {
      dragged.current = false;
      if (last < 1 || !event.isPrimary || event.button !== 0) return;
      drag.current = { id: event.pointerId, x: event.clientX, y: event.clientY, from: at.current, start: goal.current, wanted: at.current, moving: false, lastX: event.clientX, lastAt: performance.now(), speed: 0 };
    },
    onPointerMove: (event: PointerEvent<HTMLDivElement>) => {
      const mine = drag.current;
      if (!mine || mine.id !== event.pointerId) return;
      const moved = event.clientX - mine.x;
      if (!mine.moving) {
        if (Math.abs(moved) < START_PX || Math.abs(moved) < Math.abs(event.clientY - mine.y)) return;
        mine.moving = true;
        dragged.current = true;
        // Caught in mid-air: carry on from where the cards are.
        window.cancelAnimationFrame(frame.current);
        mine.from = at.current;
        mine.x = event.clientX;
        event.currentTarget.setPointerCapture(event.pointerId);
        follow();
        return;
      }
      const now = performance.now();
      if (now > mine.lastAt) mine.speed = 0.6 * (-(event.clientX - mine.lastX) / STEP_PX / ((now - mine.lastAt) / 1000)) + 0.4 * mine.speed;
      mine.lastX = event.clientX;
      mine.lastAt = now;
      const wanted = mine.from - (event.clientX - mine.x) / STEP_PX;
      mine.wanted = dragPlace(mine.start, wanted, last);
    },
    onPointerUp: (event: PointerEvent) => finish(event, false),
    onPointerCancel: (event: PointerEvent) => finish(event, true),
    onClickCapture: (event: MouseEvent) => {
      if (!dragged.current) return;
      dragged.current = false;
      event.preventDefault();
      event.stopPropagation();
    },
  };
  return { ref, handlers };
}
