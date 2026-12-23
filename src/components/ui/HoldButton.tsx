import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { haptic } from '../../utils/haptics';

/** Long enough to be meant. */
const HOLD_MS = 1500;
const EMPTY_MS = 240;

/**
 * The finger is still down when the button is full. Once the dialog has closed, lifting it would press
 * whatever lies underneath, so that one click is ignored.
 */
function ignoreUntilReleased(): void {
  const swallow = (event: Event) => {
    event.stopPropagation();
    event.preventDefault();
  };
  const done = () => {
    window.removeEventListener('pointerup', done, true);
    window.removeEventListener('pointercancel', done, true);
    // The click follows the release.
    window.setTimeout(() => window.removeEventListener('click', swallow, true), 80);
  };
  window.addEventListener('click', swallow, true);
  window.addEventListener('pointerup', done, true);
  window.addEventListener('pointercancel', done, true);
}

/**
 * For what can't be undone: press and hold until the colour has filled the button. Letting go or leaving
 * the button early empties it and nothing happens. Enter and Space are held the same way. Assistive
 * technology that can only click is asked for a second click.
 */
export function HoldButton({ label, busyLabel, busy = false, disabled = false, onConfirm, testId }: { label: string; busyLabel: string; busy?: boolean; disabled?: boolean; onConfirm: () => void; testId?: string }) {
  const button = useRef<HTMLButtonElement>(null);
  const fill = useRef<HTMLSpanElement>(null);
  const filling = useRef<Animation | null>(null);
  const byPointer = useRef(false);
  const [asked, setAsked] = useState(false);
  const confirm = useRef(onConfirm);
  confirm.current = onConfirm;

  const start = (pointer: boolean) => {
    if (busy || disabled || filling.current || !fill.current) return;
    byPointer.current = pointer;
    haptic('tap');
    // Follows real time, so the speed is even. Also shown with reduced motion: it is the progress itself.
    const animation = fill.current.animate([{ transform: 'scaleX(0)' }, { transform: 'scaleX(1)' }], { duration: HOLD_MS, easing: 'linear', fill: 'forwards' });
    filling.current = animation;
    animation.onfinish = () => {
      filling.current = null;
      haptic('warning');
      if (byPointer.current) ignoreUntilReleased();
      confirm.current();
      animation.cancel();
    };
  };
  const stop = () => {
    const animation = filling.current;
    filling.current = null;
    if (!animation || !fill.current) return;
    const reached = Number(animation.currentTime ?? 0) / HOLD_MS;
    animation.onfinish = null;
    animation.cancel();
    fill.current.animate([{ transform: `scaleX(${reached})` }, { transform: 'scaleX(0)' }], { duration: EMPTY_MS, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' });
  };

  useEffect(() => {
    const onHidden = () => document.visibilityState === 'hidden' && stop();
    window.addEventListener('blur', stop);
    document.addEventListener('visibilitychange', onHidden);
    return () => {
      window.removeEventListener('blur', stop);
      document.removeEventListener('visibilitychange', onHidden);
      if (filling.current) filling.current.onfinish = null;
    };
  }, []);

  const onPointerMove = (event: PointerEvent) => {
    const box = button.current?.getBoundingClientRect();
    if (box && (event.clientX < box.left || event.clientX > box.right || event.clientY < box.top || event.clientY > box.bottom)) stop();
  };
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key !== 'Enter' && event.key !== ' ') return;
    event.preventDefault();
    if (!event.repeat) start(false);
  };

  return (
    <button
      ref={button}
      type="button"
      className={`button hold-button${busy ? ' is-busy' : ''}`}
      disabled={disabled || busy}
      data-gesture=""
      data-testid={testId}
      onPointerDown={(event) => event.isPrimary && event.button === 0 && start(true)}
      onPointerMove={onPointerMove}
      onPointerUp={stop}
      onPointerCancel={stop}
      onPointerLeave={stop}
      onKeyDown={onKeyDown}
      onKeyUp={stop}
      onBlur={() => {
        stop();
        setAsked(false);
      }}
      onContextMenu={(event) => event.preventDefault()}
      onClick={(event) => {
        if (event.detail !== 0) return; // a finger or mouse has to hold
        if (asked) confirm.current();
        setAsked(!asked);
      }}
    >
      <span ref={fill} className="hold-button__fill" aria-hidden="true" />
      <span className="hold-button__label">{busy ? busyLabel : asked ? 'Press again to confirm' : label}</span>
    </button>
  );
}
