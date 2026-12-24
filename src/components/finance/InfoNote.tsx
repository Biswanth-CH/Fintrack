import { useEffect, useRef, useState } from 'react';
import { Info } from 'lucide-react';
import { Popover } from '../ui/Popover';

/** How long a note stays, and how long it takes to fade. */
const STAYS_MS = 2000;
const FADES_MS = 200;

/** A longer last word may still break, rather than widen its card. */
const LONGEST_KEPT_WORD = 16;

/**
 * A label or title with a very small button after it, always at the same distance and centred on the text.
 * Tapped, it says one line, such as how a figure is worked out. The button never starts a line of its own.
 */
export function InfoLabel({ text, ...note }: { text: string; label: string; info: string; testId?: string }) {
  const at = text.lastIndexOf(' ') + 1;
  return (
    <>
      {text.slice(0, at)}
      <span className={text.length - at <= LONGEST_KEPT_WORD ? 'info-note__word' : undefined}>
        {text.slice(at)}
        <InfoNote {...note} />
      </span>
    </>
  );
}

/** The button alone, for something that is itself a button. */
export function InfoNote({ label, info, testId = 'info-note' }: { label: string; info: string; testId?: string }) {
  const button = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const [leaving, setLeaving] = useState(false);
  // It goes by itself. Closed sooner, its timers go with it, so the next one gets its full time.
  useEffect(() => {
    if (!open) return undefined;
    setLeaving(false);
    const fade = window.setTimeout(() => setLeaving(true), STAYS_MS);
    const close = window.setTimeout(() => setOpen(false), STAYS_MS + FADES_MS);
    return () => {
      window.clearTimeout(fade);
      window.clearTimeout(close);
    };
  }, [open]);
  return (
    <>
      <button ref={button} type="button" className="info-note" aria-label={label} aria-expanded={open} onClick={() => setOpen(!open)} data-testid={testId}>
        <Info size={13} aria-hidden="true" />
      </button>
      {open && (
        <Popover anchor={button} onClose={() => setOpen(false)} className={`info-note__text${leaving ? ' is-leaving' : ''}`} props={{ role: 'status', 'data-testid': 'info-note-text' }}>
          {info}
        </Popover>
      )}
    </>
  );
}
