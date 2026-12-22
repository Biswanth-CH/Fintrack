import { useCallback, useEffect, useLayoutEffect, useRef, type CSSProperties, type KeyboardEvent, type ReactNode, type RefObject } from 'react';
import { createPortal } from 'react-dom';

interface PopoverProps {
  anchor: RefObject<HTMLElement>;
  onClose: (reason: 'escape' | 'outside') => void;
  children: ReactNode;
  className?: string;
  /** At least as wide as the field it opens from. */
  matchWidth?: boolean;
  /** Which edge of the field it lines up with. */
  align?: 'start' | 'end';
  onKeyDown?: (event: KeyboardEvent<HTMLDivElement>) => void;
  props?: Record<string, unknown>;
}

const EDGE = 8;
const supportsPopover = typeof HTMLElement !== 'undefined' && 'popover' in HTMLElement.prototype;

/**
 * A small panel that opens from a field, below it or above it, wherever there is room. It sits in the
 * browser's top layer (so no dialog or card can cut it off); older browsers get it at the end of the page.
 */
export function Popover({ anchor, onClose, children, className = '', matchWidth = false, align = 'start', onKeyDown, props }: PopoverProps) {
  const panel = useRef<HTMLDivElement>(null);
  const close = useRef(onClose);
  close.current = onClose;

  const place = useCallback(() => {
    const field = anchor.current?.getBoundingClientRect();
    const node = panel.current;
    if (!field || !node) return;
    const view = window.visualViewport;
    const top = view?.offsetTop ?? 0;
    const height = view?.height ?? window.innerHeight;
    if (matchWidth) node.style.minWidth = `${field.width}px`;
    node.style.maxHeight = '';
    const below = top + height - field.bottom - EDGE - 6;
    const above = field.top - top - EDGE - 6;
    const wanted = Math.min(node.scrollHeight + 2, 340);
    const up = below < wanted && above > below;
    const room = Math.max(120, Math.min(wanted, up ? above : below));
    node.style.maxHeight = `${room}px`;
    const width = node.offsetWidth;
    const left = Math.min(window.innerWidth - width - EDGE, Math.max(EDGE, align === 'end' ? field.right - width : field.left));
    node.style.left = `${left}px`;
    node.style.top = `${Math.max(top + EDGE, up ? field.top - 6 - room : field.bottom + 6)}px`;
    node.style.transformOrigin = `${align === 'end' ? '100%' : '0'} ${up ? '100%' : '0'}`;
  }, [anchor, matchWidth, align]);

  useLayoutEffect(() => {
    const node = panel.current;
    if (!node) return undefined;
    if (supportsPopover) (node as HTMLElement & { showPopover: () => void }).showPopover();
    place();
    return undefined;
  }, [place]);

  useEffect(() => {
    const outside = (event: Event) => {
      const target = event.target;
      if (target instanceof Node && (panel.current?.contains(target) || anchor.current?.contains(target))) return;
      close.current('outside');
    };
    document.addEventListener('pointerdown', outside, true);
    document.addEventListener('scroll', outside, { capture: true, passive: true });
    window.addEventListener('resize', place);
    return () => {
      document.removeEventListener('pointerdown', outside, true);
      document.removeEventListener('scroll', outside, true);
      window.removeEventListener('resize', place);
    };
  }, [anchor, place]);

  const node = (
    <div
      ref={panel}
      className={`menu ${className}`}
      style={{ top: 0, left: 0 } as CSSProperties}
      data-gesture=""
      {...(supportsPopover ? ({ popover: 'manual' } as object) : {})}
      {...props}
      // A tap in here is not a tap on the card, form or dialog around the field.
      onMouseDown={(event) => event.stopPropagation()}
      onClick={(event) => event.stopPropagation()}
      onKeyDown={(event) => {
        if (event.key === 'Escape') {
          event.preventDefault();
          event.stopPropagation(); // only the menu closes, not the dialog behind it
          onClose('escape');
          return;
        }
        onKeyDown?.(event);
      }}
    >
      {children}
    </div>
  );
  return supportsPopover ? node : createPortal(node, document.body);
}
