import { useCallback, useLayoutEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { haptic } from '../../utils/haptics';

interface PillTabsProps<T extends string> {
  tabs: readonly { value: T; label: string }[];
  value: T;
  onChange: (value: T) => void;
  label: string;
  /** Test ids are `<prefix><value>`. */
  testPrefix: string;
}

interface Drag {
  pointerId: number;
  startX: number;
  startY: number;
  moving: boolean;
  index: number;
}

/**
 * Tabs in one capsule with a pill that glides to the chosen one. Like the bottom bar: tap a tab, or
 * press and slide, and the pill follows the finger and opens the tab it is dropped on. Tabs are as
 * wide as their names, so the pill is placed from their measured positions.
 */
export function PillTabs<T extends string>({ tabs, value, onChange, label, testPrefix }: PillTabsProps<T>) {
  const bar = useRef<HTMLDivElement>(null);
  const pill = useRef<HTMLSpanElement>(null);
  const drag = useRef<Drag | null>(null);
  const suppressClick = useRef(false);
  const [hover, setHover] = useState<number | null>(null);
  const [ready, setReady] = useState(false);
  const active = tabs.findIndex((tab) => tab.value === value);
  const shown = hover ?? active;

  const nodes = () => [...(bar.current?.querySelectorAll<HTMLElement>('[role="tab"]') ?? [])];
  const place = useCallback((left: number, width: number) => {
    if (!pill.current) return;
    pill.current.style.width = `${width}px`;
    pill.current.style.transform = `translate3d(${left}px, 0, 0)`;
  }, []);
  const rest = useCallback(
    (index: number) => {
      const node = nodes()[index];
      if (node) place(node.offsetLeft, node.offsetWidth);
    },
    [place],
  );

  useLayoutEffect(() => {
    rest(active);
    // The first placement is a jump; only later ones glide.
    const frame = window.requestAnimationFrame(() => setReady(true));
    if (!bar.current || typeof ResizeObserver === 'undefined') return () => window.cancelAnimationFrame(frame);
    const observer = new ResizeObserver(() => !drag.current?.moving && rest(active));
    observer.observe(bar.current);
    return () => {
      window.cancelAnimationFrame(frame);
      observer.disconnect();
    };
  }, [active, rest]);

  const onPointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    const state = drag.current;
    const box = bar.current;
    if (!state || !box || state.pointerId !== event.pointerId) return;
    if (!state.moving) {
      const dx = Math.abs(event.clientX - state.startX);
      if (dx < 6) return;
      if (dx < Math.abs(event.clientY - state.startY)) {
        drag.current = null; // a vertical gesture belongs to the page
        return;
      }
      state.moving = true;
      try {
        box.setPointerCapture(event.pointerId);
      } catch {
        // Pointer already gone.
      }
    }
    const all = nodes();
    const first = all[0];
    const last = all[all.length - 1];
    if (!first || !last) return;
    const x = event.clientX - box.getBoundingClientRect().left - box.clientLeft;
    const index = Math.max(0, all.findIndex((node, i) => x < node.offsetLeft + node.offsetWidth || i === all.length - 1));
    const width = all[index]?.offsetWidth ?? 0;
    place(Math.min(last.offsetLeft + last.offsetWidth - width, Math.max(first.offsetLeft, x - width / 2)), width);
    if (state.index !== index) {
      state.index = index;
      haptic('tap');
    }
    setHover(index);
  };

  const finish = (commit: boolean) => {
    const state = drag.current;
    drag.current = null;
    if (!state?.moving) return;
    setHover(null);
    bar.current?.classList.remove('is-dragging');
    suppressClick.current = true;
    window.setTimeout(() => {
      suppressClick.current = false;
    }, 0);
    const target = commit ? tabs[state.index] : undefined;
    rest(target ? state.index : active);
    if (target && target.value !== value) onChange(target.value);
  };

  return (
    <div
      ref={bar}
      className={`section-bar${ready ? ' is-ready' : ''}${hover !== null ? ' is-dragging' : ''}`}
      role="tablist"
      aria-label={label}
      data-gesture=""
      onPointerDown={(event) => {
        if (event.pointerType === 'mouse' && event.button !== 0) return;
        drag.current = { pointerId: event.pointerId, startX: event.clientX, startY: event.clientY, moving: false, index: active };
      }}
      onPointerMove={onPointerMove}
      onPointerUp={() => finish(true)}
      onPointerCancel={() => finish(false)}
      onClickCapture={(event) => {
        if (!suppressClick.current) return;
        event.preventDefault();
        event.stopPropagation();
      }}
    >
      <span ref={pill} className="section-bar__pill" aria-hidden="true" data-testid={`${testPrefix}pill`} />
      {tabs.map((tab, index) => (
        <button key={tab.value} type="button" role="tab" aria-selected={tab.value === value} className={`section-bar__tab${shown === index ? ' is-active' : ''}`} onClick={() => tab.value !== value && onChange(tab.value)} data-testid={`${testPrefix}${tab.value}`}>
          {tab.label}
        </button>
      ))}
    </div>
  );
}
