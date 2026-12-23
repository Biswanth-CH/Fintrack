import { useCallback, useLayoutEffect, useRef, useState, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react';
import { haptic } from '../../utils/haptics';

export interface PillOption<T extends string> {
  value: T;
  label: ReactNode;
}

interface PillBarProps<T extends string> {
  options: readonly PillOption<T>[];
  value: T;
  onChange: (value: T) => void;
  /** Names the group for screen readers: a text, or the id of its visible label. */
  label?: string;
  labelledBy?: string;
  /** `tabs` switches sections of a page; `choice` picks one value. */
  kind: 'tabs' | 'choice';
  className?: string;
  /** Test ids are `<prefix><value>`. */
  testPrefix?: string;
}

interface Drag {
  pointerId: number;
  startX: number;
  startY: number;
  moving: boolean;
  index: number;
}

/**
 * A screen opens with several bars. Measuring one right after moving another makes the browser lay the
 * page out again each time, so they are all measured first, then all placed, still before the first paint.
 */
let waiting: (() => (() => void) | undefined)[] = [];
function placeTogether(measure: () => (() => void) | undefined): void {
  if (waiting.push(measure) > 1) return;
  queueMicrotask(() => {
    const all = waiting;
    waiting = [];
    all.map((each) => each()).forEach((write) => write?.());
  });
}

/**
 * Options in one capsule with a pill that glides to the chosen one. Like the bottom bar: tap one, or
 * press and slide, and the pill follows the finger and picks the option it is dropped on. Options can
 * differ in width, so the pill is placed from their measured positions.
 */
export function PillBar<T extends string>({ options, value, onChange, label, labelledBy, kind, className = '', testPrefix }: PillBarProps<T>) {
  const base = kind === 'tabs' ? 'section-bar' : 'segmented';
  const item = kind === 'tabs' ? 'section-bar__tab' : 'segmented__option';
  const bar = useRef<HTMLDivElement>(null);
  const pill = useRef<HTMLSpanElement>(null);
  const drag = useRef<Drag | null>(null);
  const suppressClick = useRef(false);
  const [hover, setHover] = useState<number | null>(null);
  const [ready, setReady] = useState(false);
  const active = options.findIndex((option) => option.value === value);
  const shown = hover ?? active;

  const nodes = () => [...(bar.current?.querySelectorAll<HTMLElement>('[data-pill-option]') ?? [])];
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
    placeTogether(() => {
      const node = nodes()[active];
      if (!node) return undefined;
      const [left, width] = [node.offsetLeft, node.offsetWidth];
      return () => place(left, width);
    });
    // The first placement is a jump; only later ones glide.
    const frame = window.requestAnimationFrame(() => setReady(true));
    if (!bar.current || typeof ResizeObserver === 'undefined') return () => window.cancelAnimationFrame(frame);
    const observer = new ResizeObserver(() => !drag.current?.moving && rest(active));
    observer.observe(bar.current);
    for (const node of nodes()) observer.observe(node); // a font arriving late changes their widths
    return () => {
      window.cancelAnimationFrame(frame);
      observer.disconnect();
    };
  }, [active, rest, place]);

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
    const target = commit ? options[state.index] : undefined;
    rest(target ? state.index : active);
    if (target && target.value !== value) onChange(target.value);
  };

  return (
    <div
      ref={bar}
      className={`${base}${className && ` ${className}`}${ready ? ' is-ready' : ''}${hover !== null ? ' is-dragging' : ''}`}
      role={kind === 'tabs' ? 'tablist' : 'radiogroup'}
      aria-label={label}
      aria-labelledby={labelledBy}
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
      <span ref={pill} className={`${base}__pill${kind === 'choice' && options[shown] ? ` ${base}__pill--${options[shown].value}` : ''}`} aria-hidden="true" data-testid={testPrefix && `${testPrefix}pill`} />
      {options.map((option, index) => (
        <button
          key={option.value}
          type="button"
          role={kind === 'tabs' ? 'tab' : 'radio'}
          aria-selected={kind === 'tabs' ? option.value === value : undefined}
          aria-checked={kind === 'choice' ? option.value === value : undefined}
          className={`${item}${shown === index ? ' is-active' : ''}`}
          onClick={() => option.value !== value && onChange(option.value)}
          data-pill-option=""
          data-testid={testPrefix && `${testPrefix}${option.value}`}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}

/** A small switch between two to four values, with the same pill. */
export function Segmented<T extends string>(props: Omit<PillBarProps<T>, 'kind'>) {
  return <PillBar kind="choice" {...props} />;
}
