import { useEffect, useId, useLayoutEffect, useRef, useState, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import { BackButton } from './BackButton';
import { lastTap } from '../utils/press';

interface ModalProps {
  isOpen: boolean;
  title: string;
  description?: string;
  onClose: () => void;
  children: ReactNode;
  /** Shown on top of the sheet, e.g. an icon badge. */
  icon?: ReactNode;
  /**
   * `sheet`: bottom sheet on phones (short confirmations).
   * `top`: anchored near the top on phones so forms stay above the keyboard.
   * Both are centred dialogs on larger screens.
   */
  placement?: 'sheet' | 'top' | 'page';
  /** `page` only: label of the back button (it calls onClose). */
  backLabel?: string;
}

/** How long closing takes (matches `lg-close` in glass.css). */
const EXIT_MS = 220;

function prefersInstantMotion(): boolean {
  if (typeof window === 'undefined') return true;
  const setting = document.documentElement.dataset.motion;
  return setting === 'off' || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches === true;
}

const FOCUSABLE_SELECTOR =
  'a[href], button:not([disabled]), input:not([disabled]), textarea:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])';

/**
 * Accessible modal shell. Handles Escape, backdrop click, focus trapping,
 * focus restore and scroll lock. The backdrop tracks the *visual* viewport,
 * so when the on-screen keyboard opens the dialog shrinks to the visible area
 * and scrolls internally instead of hiding fields and buttons behind the keyboard.
 */
export function Modal(props: ModalProps) {
  return props.placement === 'page' ? <ModalPage {...props} /> : <ModalDialog {...props} />;
}

/**
 * The same content as a full page instead of a pop-up: back button, title,
 * then the content.
 */
function ModalPage({ isOpen, title, description, onClose, children, icon, backLabel = 'Back' }: ModalProps) {
  const titleId = useId();
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  useEffect(() => {
    if (!isOpen) return undefined;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !document.querySelector('.modal-backdrop')) onCloseRef.current();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [isOpen]);
  if (!isOpen) return null;
  return (
    <section className="modal-page" aria-labelledby={titleId}>
      <nav className="top-bar" aria-label="Page navigation">
        <BackButton label={backLabel} onClick={onClose} />
      </nav>
      <header className="modal-page__header">
        {icon && <div className="modal-page__icon">{icon}</div>}
        <div>
          <h1 id={titleId} className="page-title">
            {title}
          </h1>
          {description && <p className="modal-page__description">{description}</p>}
        </div>
      </header>
      <div className="modal-page__body">{children}</div>
    </section>
  );
}

function ModalDialog({ isOpen, title, description, onClose, children, icon, placement = 'sheet' }: ModalProps) {
  const backdropRef = useRef<HTMLDivElement>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  const titleId = useId();
  const descriptionId = useId();
  // Keep the latest onClose without re-running the open/close effect,
  // which would otherwise steal focus on every parent render.
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  // It grows out of what was tapped, and shrinks back into it. offsetTop ignores the animation itself.
  useLayoutEffect(() => {
    const dialog = dialogRef.current;
    const tap = lastTap();
    if (!isOpen || !dialog) return;
    delete dialog.dataset.dragged;
    if (!tap) {
      dialog.style.removeProperty('--from');
      return;
    }
    const top = backdropRef.current?.getBoundingClientRect().top ?? 0;
    dialog.style.setProperty('--from', `${Math.round(tap.x - dialog.offsetLeft)}px ${Math.round(tap.y - top - dialog.offsetTop)}px`);
    dialog.style.setProperty('--from-scale', '0.4');
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;

    const previouslyFocused = document.activeElement as HTMLElement | null;
    const dialog = dialogRef.current;
    const autoFocusTarget =
      dialog?.querySelector<HTMLElement>('[data-autofocus]') ??
      dialog?.querySelector<HTMLElement>(FOCUSABLE_SELECTOR);
    autoFocusTarget?.focus({ preventScroll: true });

    const { overflow } = document.body.style;
    document.body.style.overflow = 'hidden';

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.stopPropagation();
        onCloseRef.current();
        return;
      }
      if (event.key !== 'Tab' || !dialog) return;
      const focusable = Array.from(dialog.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR));
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (!first || !last) return;
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };

    // Follow the visual viewport (shrinks when the mobile keyboard opens).
    const viewport = window.visualViewport;
    const syncViewport = () => {
      const backdrop = backdropRef.current;
      if (!backdrop || !viewport) return;
      backdrop.style.setProperty('--vv-height', `${viewport.height}px`);
      backdrop.style.setProperty('--vv-top', `${viewport.offsetTop}px`);
    };
    syncViewport();
    viewport?.addEventListener('resize', syncViewport);
    viewport?.addEventListener('scroll', syncViewport);

    // Keep the focused field visible inside the dialog once the keyboard has opened.
    const onFocusIn = (event: FocusEvent) => {
      const target = event.target as HTMLElement | null;
      if (!target?.matches('input, select, textarea')) return;
      window.setTimeout(() => target.scrollIntoView({ block: 'nearest' }), 300);
    };
    dialog?.addEventListener('focusin', onFocusIn);

    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      viewport?.removeEventListener('resize', syncViewport);
      viewport?.removeEventListener('scroll', syncViewport);
      dialog?.removeEventListener('focusin', onFocusIn);
      document.body.style.overflow = overflow;
      previouslyFocused?.focus?.({ preventScroll: true });
    };
  }, [isOpen]);

  // Liquid Glass: keep the sheet on screen briefly after closing so it can sink away instead of vanishing.
  const [leaving, setLeaving] = useState(false);
  const wasOpen = useRef(isOpen);
  useEffect(() => {
    if (wasOpen.current && !isOpen && !prefersInstantMotion()) {
      setLeaving(true);
      const timer = window.setTimeout(() => setLeaving(false), EXIT_MS);
      wasOpen.current = isOpen;
      return () => window.clearTimeout(timer);
    }
    wasOpen.current = isOpen;
    if (isOpen) setLeaving(false);
    return undefined;
  }, [isOpen]);

  // Liquid Glass: drag a bottom sheet down by its top edge to close it.
  const sheetDrag = useRef<{ id: number; y: number; t: number; dy: number } | null>(null);
  // Without this the phone takes the swipe for scrolling and the sheet springs back.
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!isOpen || !dialog) return undefined;
    const onTouchMove = (event: TouchEvent) => {
      const touch = event.touches[0];
      if (sheetDrag.current && touch && touch.clientY > sheetDrag.current.y && event.cancelable) event.preventDefault();
    };
    dialog.addEventListener('touchmove', onTouchMove, { passive: false });
    return () => dialog.removeEventListener('touchmove', onTouchMove);
  }, [isOpen]);
  const onSheetPointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    const dialog = dialogRef.current;
    if (placement !== 'sheet' || !dialog || dialog.scrollTop > 0) return;
    if (event.target instanceof Element && event.target.closest('button, input, select, textarea, a, .menu')) return; // a menu may lie over the top of the sheet
    if (event.clientY - dialog.getBoundingClientRect().top > 72) return;
    sheetDrag.current = { id: event.pointerId, y: event.clientY, t: event.timeStamp, dy: 0 };
    try {
      dialog.setPointerCapture?.(event.pointerId);
    } catch {
      // Pointer already released.
    }
  };
  const onSheetPointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    const drag = sheetDrag.current;
    const dialog = dialogRef.current;
    if (!drag || drag.id !== event.pointerId || !dialog) return;
    const raw = event.clientY - drag.y;
    drag.dy = raw > 0 ? raw : raw * 0.15; // rubber band upwards
    dialog.style.transition = 'none';
    dialog.style.transform = `translate3d(0, ${drag.dy}px, 0)`;
  };
  const onSheetPointerEnd = (event: ReactPointerEvent<HTMLDivElement>) => {
    const drag = sheetDrag.current;
    const dialog = dialogRef.current;
    sheetDrag.current = null;
    if (!drag || drag.id !== event.pointerId || !dialog) return;
    const velocity = drag.dy / Math.max(1, event.timeStamp - drag.t);
    dialog.style.transition = '';
    if (drag.dy > 110 || (drag.dy > 30 && velocity > 0.6)) {
      dialog.dataset.dragged = '';
      onClose();
      window.setTimeout(() => {
        dialog.style.transform = '';
      }, EXIT_MS + 20);
    } else {
      dialog.style.transition = 'transform 300ms cubic-bezier(0.32, 1.25, 0.5, 1)';
      dialog.style.transform = '';
      window.setTimeout(() => {
        dialog.style.transition = '';
      }, 320);
    }
  };

  if (!isOpen && !leaving) return null;
  const closing = !isOpen;

  // Rendered into <body>, so no sticky / stacked parent (e.g. the app header) can place the
  // dialog below the bottom navigation.
  return createPortal(
    <div
      ref={backdropRef}
      className={`modal-backdrop modal-backdrop--${placement}${closing ? ' is-closing' : ''}`}
      onMouseDown={(event) => !closing && event.target === event.currentTarget && onClose()}
      aria-hidden={closing || undefined}
    >
      <div
        ref={dialogRef}
        className={`modal modal--${placement}`}
        onPointerDown={onSheetPointerDown}
        onPointerMove={onSheetPointerMove}
        onPointerUp={onSheetPointerEnd}
        onPointerCancel={onSheetPointerEnd}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={description ? descriptionId : undefined}
      >
        {placement === 'sheet' && <div className="modal__handle" aria-hidden="true" />}
        <button type="button" className="icon-button modal__close" onClick={onClose} aria-label="Close dialog">
          <X size={20} aria-hidden="true" />
        </button>
        {icon && <div className="modal__icon">{icon}</div>}
        <h2 id={titleId} className="modal__title">
          {title}
        </h2>
        {description && (
          <p id={descriptionId} className="modal__description">
            {description}
          </p>
        )}
        {children}
      </div>
    </div>,
    document.body,
  );
}
