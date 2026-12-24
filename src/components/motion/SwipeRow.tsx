import { useEffect, useRef, useState, type CSSProperties, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react';
import type { LucideIcon } from 'lucide-react';
import { haptic } from '../../utils/haptics';
import { rubberBand, SWIPE, swipeRest } from '../../utils/motion';

export interface SwipeAction {
  /** Shown under the icon on Home. Elsewhere only the icon shows, and screen readers say this, or `name`. */
  label: string;
  /** Shows its name below an icon that is not clear by itself. */
  worded?: boolean;
  /** Full name for screen readers, when the label alone doesn't say what it acts on. */
  name?: string;
  icon: LucideIcon;
  tone?: 'neutral' | 'brand' | 'positive' | 'danger';
  onPress: () => void;
}

interface SwipeRowProps {
  actions: readonly SwipeAction[];
  children: ReactNode;
  className?: string;
  style?: CSSProperties;
  /** Off while the list is being rearranged, so the two gestures never compete. */
  disabled?: boolean;
  /** Actions on top of each other instead of side by side: for cards half as wide. */
  stacked?: boolean;
  /** Home: the name shows with the icon. */
  labelled?: boolean;
  testId?: string;
}

/** How wide each action is. Together they fill the room the row makes, from edge to edge. */
const ACTION_WIDTH = 64;
/** With names, and with names beside the icons. */
const LABELLED_WIDTH = 76;
const STACKED_WIDTH = 88;
/** Only one row is open at a time. */
let closeOpenRow: (() => void) | null = null;

/**
 * Swipe a row left to reveal its actions. They wait outside the row and come in beside it, so nothing of
 * them can show around a card that is at rest or pressed. Vertical movement always belongs to the page
 * (`touch-action: pan-y`, and the row only takes over once the finger is clearly moving sideways).
 * Keyboard and screen-reader users reach the same buttons by tabbing: focusing one opens the row.
 */
export function SwipeRow({ actions, children, className = '', style, disabled = false, stacked = false, labelled = false, testId }: SwipeRowProps) {
  const width = actions.length === 0 ? 0 : stacked ? STACKED_WIDTH : actions.length * (labelled ? LABELLED_WIDTH : ACTION_WIDTH);
  const surface = useRef<HTMLDivElement>(null);
  const drawer = useRef<HTMLDivElement>(null);
  const root = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const gesture = useRef<{ id: number; x: number; y: number; base: number; offset: number; lastX: number; lastT: number; velocity: number; active: boolean } | null>(null);
  const swallowClick = useRef(false);

  const paint = (offset: number, settle: boolean) => {
    const element = surface.current;
    if (!element) return;
    root.current?.classList.toggle('is-dragged', !settle);
    element.style.transform = offset === 0 ? '' : `translate3d(${offset}px, 0, 0)`;
    if (!drawer.current) return;
    // Pulled past its end, the actions grow with it, so no gap opens at either side.
    drawer.current.style.transform = offset === 0 ? '' : `translate3d(${Math.max(0, width + offset)}px, 0, 0)`;
    drawer.current.style.width = `${Math.max(width, -offset)}px`;
    // Fully there a little before the row is all the way open.
    drawer.current.style.setProperty('--shown', String(Math.min(1, Math.max(0, -offset / (width * 0.6)))));
  };
  const rest = (next: boolean) => {
    setOpen(next);
    paint(next ? -width : 0, true);
  };
  const close = useRef(() => rest(false));
  close.current = () => rest(false);

  useEffect(() => {
    if (!open) return undefined;
    const mine = () => close.current();
    if (closeOpenRow && closeOpenRow !== mine) closeOpenRow();
    closeOpenRow = mine;
    const outside = (event: Event) => {
      if (!(event.target instanceof Node) || !root.current?.contains(event.target)) mine();
    };
    document.addEventListener('pointerdown', outside, true);
    // Tabbing to a button may scroll the page to it: that must not close the row again.
    const scrolled = () => {
      if (!drawer.current?.querySelector(':focus-visible')) mine();
    };
    document.addEventListener('scroll', scrolled, { capture: true, passive: true });
    return () => {
      if (closeOpenRow === mine) closeOpenRow = null;
      document.removeEventListener('pointerdown', outside, true);
      document.removeEventListener('scroll', scrolled, true);
    };
  }, [open]);

  useEffect(() => {
    if (disabled) close.current();
  }, [disabled]);

  const onPointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (disabled || width === 0 || (event.pointerType === 'mouse' && event.button !== 0)) return;
    const base = open ? -width : 0;
    gesture.current = { id: event.pointerId, x: event.clientX, y: event.clientY, base, offset: base, lastX: event.clientX, lastT: event.timeStamp, velocity: 0, active: false };
  };
  const onPointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    const state = gesture.current;
    if (!state || state.id !== event.pointerId) return;
    const dx = event.clientX - state.x;
    const dy = event.clientY - state.y;
    if (!state.active) {
      if (Math.abs(dy) > 8 && Math.abs(dy) >= Math.abs(dx)) {
        gesture.current = null; // a scroll
        return;
      }
      if (Math.abs(dx) < 10 || Math.abs(dx) < Math.abs(dy) * 1.4) return;
      state.active = true;
      state.x = event.clientX; // start from here: no jump of the first 10px
      try {
        surface.current?.setPointerCapture(event.pointerId);
      } catch {
        // Pointer already gone.
      }
      return;
    }
    const dt = Math.max(1, event.timeStamp - state.lastT);
    state.velocity = state.velocity * 0.5 + ((event.clientX - state.lastX) / dt) * 0.5;
    state.lastX = event.clientX;
    state.lastT = event.timeStamp;
    const raw = state.base + event.clientX - state.x;
    // Past either end the row resists.
    const past = raw > 0 ? raw : Math.min(0, raw + width);
    state.offset = past === 0 ? raw : (raw > 0 ? 0 : -width) + rubberBand(past, SWIPE.give / 0.6);
    paint(state.offset, false);
  };
  const onPointerEnd = (event: ReactPointerEvent<HTMLDivElement>) => {
    const state = gesture.current;
    gesture.current = null;
    if (!state || state.id !== event.pointerId || !state.active) return;
    swallowClick.current = true;
    window.setTimeout(() => {
      swallowClick.current = false;
    }, 0);
    const next = event.type !== 'pointercancel' && swipeRest(state.offset, state.velocity, width) !== 0;
    if (next && !open) haptic('tap');
    rest(next);
  };

  return (
    <div ref={root} className={`swipe-row${open ? ' is-open' : ''}${stacked ? ' swipe-row--stacked' : ''}${labelled ? ' swipe-row--labelled' : ''} ${className}`} style={style} data-testid={testId}>
      <div
        ref={drawer}
        className="swipe-row__actions"
        style={{ width }}
        onBlur={(event) => {
          if (open && event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) rest(false);
        }}
      >
        {actions.map(({ label, name, icon: Icon, tone = 'neutral', worded = false, onPress }) => (
          <button
            key={label}
            type="button"
            aria-label={name}
            title={name ?? label}
            className={`swipe-row__action swipe-row__action--${tone}${worded ? ' swipe-row__action--worded' : ''}`}
            onFocus={(event) => {
              if (event.currentTarget.matches(':focus-visible') && !open) rest(true);
            }}
            onClick={() => {
              rest(false);
              onPress();
            }}
          >
            <Icon size={18} aria-hidden="true" />
            <span className={labelled || worded ? undefined : 'visually-hidden'}>{label}</span>
          </button>
        ))}
      </div>
      <div
        ref={surface}
        className="swipe-row__surface"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerEnd}
        onPointerCancel={onPointerEnd}
        onClickCapture={(event) => {
          if (!swallowClick.current && !open) return;
          // A swipe is not a tap, and a tap on an open row only closes it.
          event.preventDefault();
          event.stopPropagation();
          if (!swallowClick.current) rest(false);
        }}
      >
        {children}
      </div>
    </div>
  );
}
