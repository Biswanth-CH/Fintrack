import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { ArrowLeftRight, ChartNoAxesColumn, House, Plus, UserRound } from 'lucide-react';
import { scrollAppToTop } from '../hooks/useScrollShell';
import { useNavSize } from '../hooks/useNavSize';
import { haptic } from '../utils/haptics';
import { NAV_TABS, nearestTabForOffset, pillOffsetAt, type NavTabId } from '../utils/navTabs';

interface BottomNavProps {
  /** The open page: another one brings the bar back to full size. */
  page: string;
  activeTab: NavTabId;
  onSelect: (tab: NavTabId) => void;
  /** The Profile tab was pressed and held. */
  onHoldProfile: () => void;
  /** The Profile tab was tapped twice. True when that did something, so the second tap is not one of its own. */
  onDoubleTapProfile: () => boolean;
}

const LABEL: Record<NavTabId, string> = {
  home: 'Home',
  analytics: 'Reports',
  add: 'Add',
  transactions: 'Transactions',
  profile: 'Profile',
};
const ICON = { home: House, analytics: ChartNoAxesColumn, add: Plus, transactions: ArrowLeftRight, profile: UserRound } as const;

/** Inner padding of the bar (px) — the pill's track starts and ends this far inside the bar. */
const TRACK_INSET = 5;

/** How long Profile is held before it opens the logins, and how far the finger may drift meanwhile. */
const HOLD_MS = 450;
const HOLD_DRIFT = 10;
/** Two taps on Profile this close together are a double tap. */
const DOUBLE_TAP_MS = 350;
/** A quick tap still shows the bar growing. */
const TOUCH_MIN_MS = 140;

interface DragState {
  pointerId: number;
  startX: number;
  startY: number;
  dragging: boolean;
  offset: number;
  lastX: number;
  lastT: number;
  velocity: number;
}

/**
 * Floating Liquid Glass tab bar (reused from GymTrack; five FinTrack tabs, Add in the centre). Tap a tab, or press anywhere on the bar and slide: the glass pill
 * follows the finger 1:1 (no React render per frame), stretches with the speed of the slide,
 * lights up the tab under it, and when the finger lifts it springs onto the nearest tab and
 * opens it. The bar is a little larger while it is touched. Holding Profile offers the other logins,
 * tapping it twice opens the next one. The first of the two opens Profile at once.
 * Keyboard and screen readers use the tabs as normal buttons.
 */
export function BottomNav({ page, activeTab, onSelect, onHoldProfile, onDoubleTapProfile }: BottomNavProps) {
  const barRef = useRef<HTMLDivElement>(null);
  const pillRef = useRef<HTMLSpanElement>(null);
  const drag = useRef<DragState | null>(null);
  const frame = useRef(0);
  const suppressClick = useRef(false);
  const [hoverIndex, setHoverIndex] = useState<number | null>(null);
  const hovered = useRef<number | null>(null);
  const [dragging, setDragging] = useState(false);
  // After the finger lifts, the pill glides home slowly instead of snapping.
  const [settling, setSettling] = useState(false);
  const settleTimer = useRef(0);
  const [touched, setTouched] = useState(false);
  const { expand } = useNavSize(barRef, page, touched);
  const touch = useRef({ at: 0, timer: 0 });
  const holdTimer = useRef(0);
  /** This press has already opened the logins: letting go does nothing more. */
  const held = useRef(false);
  const profileTap = useRef(-Infinity);
  /** The tab the finger went down on. The bar grows under it, so the finger can lift over the next one. */
  const pressed = useRef<NavTabId | null>(null);
  const tabs = NAV_TABS;
  const count = tabs.length;
  const active = activeTab;
  const activeIndex = tabs.indexOf(active);
  // After a drag lands on a tab, hold the pill there until the route catches up.
  const [pendingIndex, setPendingIndex] = useState<number | null>(null);
  useEffect(() => setPendingIndex(null), [activeIndex]);

  useEffect(
    () => () => {
      window.cancelAnimationFrame(frame.current);
      window.clearTimeout(settleTimer.current);
      window.clearTimeout(holdTimer.current);
      window.clearTimeout(touch.current.timer);
    },
    [],
  );

  const letGo = () => {
    window.clearTimeout(holdTimer.current);
    window.clearTimeout(touch.current.timer);
    touch.current.timer = window.setTimeout(() => setTouched(false), Math.max(0, touch.current.at + TOUCH_MIN_MS - performance.now()));
  };

  // A finger or mouse can be let go anywhere, not only over the bar.
  useEffect(() => {
    if (!touched) return undefined;
    const onHidden = () => document.visibilityState === 'hidden' && letGo();
    window.addEventListener('pointerup', letGo);
    window.addEventListener('pointercancel', letGo);
    window.addEventListener('blur', letGo);
    document.addEventListener('visibilitychange', onHidden);
    return () => {
      window.removeEventListener('pointerup', letGo);
      window.removeEventListener('pointercancel', letGo);
      window.removeEventListener('blur', letGo);
      document.removeEventListener('visibilitychange', onHidden);
    };
  }, [touched]);

  // After a hold the finger lifts over the open sheet: without this, phones would send it a click and close it.
  useEffect(() => {
    const bar = barRef.current;
    const onTouchEnd = (event: TouchEvent) => held.current && event.cancelable && event.preventDefault();
    bar?.addEventListener('touchend', onTouchEnd, { passive: false });
    return () => bar?.removeEventListener('touchend', onTouchEnd);
  }, []);

  const shownIndex = hoverIndex ?? pendingIndex ?? activeIndex;
  // Which edge of the pill leads. Set in the same render as the move, so the front edge sets off
  // first and the back edge follows (see .is-moving--* in shell.css).
  const [travel, setTravel] = useState<{ index: number; direction: 'left' | 'right' | null }>({ index: shownIndex, direction: null });
  if (travel.index !== shownIndex) setTravel({ index: shownIndex, direction: shownIndex > travel.index ? 'right' : 'left' });

  const select = (tab: NavTabId) => {
    expand();
    if (tab !== active) haptic('tap');
    else scrollAppToTop(); // tapping the open tab returns to the top
    onSelect(tab);
  };

  /** `at` is when the finger tapped, not when a busy phone got round to it: the first tap opens Profile, which takes a moment. */
  const tap = (tab: NavTabId, at: number) => {
    const twice = tab === 'profile' && at - profileTap.current < DOUBLE_TAP_MS;
    profileTap.current = tab === 'profile' && !twice ? at : -Infinity;
    if (twice && onDoubleTapProfile()) haptic('tap');
    else select(tab);
  };

  const track = () => {
    const bar = barRef.current;
    if (!bar) return null;
    const rect = bar.getBoundingClientRect();
    // The small bar is the same bar drawn smaller: the finger moves in screen pixels, the pill in the bar's own.
    const scale = rect.width / bar.offsetWidth || 1;
    return { left: rect.left + TRACK_INSET * scale, width: rect.width - TRACK_INSET * 2 * scale, scale };
  };

  /** Paint the pill at `offset` px with a speed-based stretch — straight to the DOM, once per frame. */
  const paint = () => {
    frame.current = 0;
    const state = drag.current;
    const pill = pillRef.current;
    if (!state || !pill) return;
    const bounds = track();
    if (!bounds) return;
    // Stretches with speed, but never past the ends of the bar.
    const slot = bounds.width / count;
    const stretch = Math.min(slot * 0.2, Math.abs(state.velocity) * slot * 0.14);
    pill.style.left = `${TRACK_INSET + Math.max(0, state.offset - stretch / 2) / bounds.scale}px`;
    pill.style.right = `${TRACK_INSET + Math.max(0, bounds.width - state.offset - slot - stretch / 2) / bounds.scale}px`;
  };

  const onPointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    if ((event.pointerType === 'mouse' && event.button !== 0) || !event.isPrimary) return;
    held.current = false;
    // By position, so the round corners between two tabs count too.
    const bounds = track();
    const slot = bounds ? Math.floor(((event.clientX - bounds.left) / bounds.width) * count) : 0;
    const tab = tabs[Math.max(0, Math.min(count - 1, slot))] ?? null;
    pressed.current = tab;
    window.clearTimeout(touch.current.timer);
    touch.current.at = performance.now();
    setTouched(true);
    expand();
    window.clearTimeout(holdTimer.current);
    if (tab === 'profile') {
      holdTimer.current = window.setTimeout(() => {
        held.current = true;
        drag.current = null;
        haptic('tap');
        letGo();
        onHoldProfile();
      }, HOLD_MS);
    }
    drag.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      dragging: false,
      offset: 0,
      lastX: event.clientX,
      lastT: event.timeStamp,
      velocity: 0,
    };
  };

  const onPointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    const state = drag.current;
    if (!state || state.pointerId !== event.pointerId) return;
    const dx = event.clientX - state.startX;
    if (Math.hypot(dx, event.clientY - state.startY) > HOLD_DRIFT) window.clearTimeout(holdTimer.current);
    // Off the bar it goes back to its size, and grows again when the finger returns.
    const rect = barRef.current?.getBoundingClientRect();
    const over = !rect || (event.clientX > rect.left - HOLD_DRIFT && event.clientX < rect.right + HOLD_DRIFT && event.clientY > rect.top - HOLD_DRIFT);
    if (!over) letGo();
    else {
      window.clearTimeout(touch.current.timer);
      setTouched(true);
    }
    if (!state.dragging) {
      if (Math.abs(dx) < 6) return;
      if (Math.abs(dx) < Math.abs(event.clientY - state.startY)) return; // not a slide along the bar
      state.dragging = true;
      pressed.current = null;
      window.clearTimeout(holdTimer.current);
      try {
        barRef.current?.setPointerCapture?.(event.pointerId);
      } catch {
        // The pointer may already be gone (fast flick); moves still arrive while over the bar.
      }
      setDragging(true);
    }
    const bounds = track();
    if (!bounds) return;
    const dt = Math.max(1, event.timeStamp - state.lastT);
    state.velocity = state.velocity * 0.6 + ((event.clientX - state.lastX) / dt) * 0.4; // px per ms, smoothed
    state.lastX = event.clientX;
    state.lastT = event.timeStamp;
    state.offset = pillOffsetAt(event.clientX, bounds.left, bounds.width, count);
    const index = nearestTabForOffset(state.offset, bounds.width, count);
    if (hovered.current !== index) {
      hovered.current = index;
      haptic('tap');
      setHoverIndex(index);
    }
    if (!frame.current) frame.current = window.requestAnimationFrame(paint);
  };

  const finish = (commit: boolean) => {
    const state = drag.current;
    drag.current = null;
    window.cancelAnimationFrame(frame.current);
    frame.current = 0;
    // Switch to the slow glide BEFORE releasing the pill, so the browser animates from the
    // finger's spot (while dragging there is no transform transition, so it would jump).
    if (state?.dragging && barRef.current) {
      barRef.current.classList.remove('is-dragging');
      barRef.current.classList.add('is-settling');
    }
    const pill = pillRef.current;
    // Hand the pill back to CSS: it springs from where the finger left it to its tab.
    if (pill) {
      pill.style.left = '';
      pill.style.right = '';
    }
    if (state?.dragging) {
      window.clearTimeout(settleTimer.current);
      setSettling(true);
      settleTimer.current = window.setTimeout(() => setSettling(false), 400);
    }
    setDragging(false);
    setHoverIndex(null);
    hovered.current = null;
    if (!state?.dragging) return;
    suppressClick.current = true;
    window.setTimeout(() => {
      suppressClick.current = false;
    }, 0);
    if (!commit) return;
    const bounds = track();
    const target = bounds ? nearestTabForOffset(state.offset, bounds.width, count) : activeIndex;
    const targetTab = tabs[target];
    if (target !== activeIndex && targetTab) {
      setPendingIndex(target);
      select(targetTab);
    }
  };

  return (
    <nav className="bottom-nav" aria-label="Primary" data-testid="bottom-nav">
      <div
        className={`bottom-nav__inner${dragging ? ' is-dragging' : ''}${settling ? ' is-settling' : ''}${travel.direction ? ` is-moving--${travel.direction}` : ''}`}
        ref={barRef}
        style={{ ['--active-index' as string]: shownIndex, ['--tab-count' as string]: count }}
        onFocus={(event) => event.target.matches(':focus-visible') && expand()}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={() => finish(true)}
        onPointerCancel={() => finish(false)}
        onClickCapture={(event) => {
          const tab = pressed.current;
          pressed.current = null;
          if (event.detail === 0) return; // keyboard and screen readers
          if (!tab && !suppressClick.current) return;
          event.preventDefault();
          event.stopPropagation();
          if (tab && !held.current && !suppressClick.current) tap(tab, event.timeStamp);
        }}
        onContextMenu={(event) => event.preventDefault()}
        data-active-index={activeIndex}
      >
        <span className="bottom-nav__pill" ref={pillRef} aria-hidden="true" data-testid="nav-pill" />
        {tabs.map((tab, index) => {
          const isActive = index === activeIndex;
          const isHighlighted = index === shownIndex;
          const Icon = ICON[tab];
          return (
            <button
              key={tab}
              type="button"
              className={`bottom-nav__item bottom-nav__item--${tab}${isHighlighted ? ' is-active' : ''}`}
              aria-current={isActive ? 'page' : undefined}
              onClick={() => select(tab)}
              data-testid={`nav-${tab}`}
            >
              <span className="bottom-nav__icon">
                <Icon size={tab === 'add' ? 22 : 24} strokeWidth={tab === 'add' ? 2.6 : 2} aria-hidden="true" />
              </span>
              <span className="bottom-nav__label">{LABEL[tab]}</span>
            </button>
          );
        })}
      </div>
    </nav>
  );
}
