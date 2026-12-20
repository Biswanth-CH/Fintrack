import { useEffect, useState } from 'react';

/**
 * Odometer-style number (reused from GymTrack): each digit is a vertical strip of 0–9 that rolls to its
 * value (pure CSS transform transitions, shortened / removed by the animation setting and
 * reduced motion). Screen readers and copied text get the plain value once; the strips are
 * drawn with CSS pseudo-content and hidden from assistive technology.
 */

export interface OdometerPart {
  kind: 'digit' | 'text';
  value: string;
  key: string;
}

/** Splits formatted text into rolling digits and static characters (keys keep digit positions stable from the right). Exported for tests. */
export function odometerParts(text: string): OdometerPart[] {
  const chars = [...text];
  return chars.map((char, index) => {
    const fromRight = chars.length - index;
    return /\d/.test(char) ? { kind: 'digit', value: char, key: `d${fromRight}` } : { kind: 'text', value: char, key: `t${fromRight}-${char}` };
  });
}

interface AnimatedNumberProps {
  /** Text to show, e.g. "₹12,345.50" (format money first; this only animates digits). */
  value: string;
  className?: string;
  'data-testid'?: string;
}

export function AnimatedNumber({ value, className = '', ...rest }: AnimatedNumberProps) {
  // First paint shows zeros, then rolls to the value (so numbers "count in" when a page opens).
  const [shown, setShown] = useState(() => value.replace(/\d/g, '0'));
  useEffect(() => {
    const frame = window.requestAnimationFrame(() => setShown(value));
    return () => window.cancelAnimationFrame(frame);
  }, [value]);
  return (
    <span className={`odometer ${className}`.trim()} data-value={value} data-testid={rest['data-testid']}>
      <span className="visually-hidden">{value}</span>
      <span className="odometer__strips" aria-hidden="true">
        {odometerParts(shown).map((part) =>
          part.kind === 'digit' ? (
            <span key={part.key} className="odometer__digit">
              {/* The 0–9 reel is drawn with CSS content, so copied / read text is just the real value. */}
              <span className="odometer__reel" style={{ transform: `translateY(-${Number(part.value) * 10}%)` }} />
            </span>
          ) : (
            <span key={part.key} className="odometer__char" data-char={part.value === " " ? "\u00a0" : part.value} />
          ),
        )}
      </span>
    </span>
  );
}
