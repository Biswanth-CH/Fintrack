import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { SwipeHint } from './SwipeHint';

/** A table in the box it scrolls sideways in, and one line below on what its rows do. Swiping is only mentioned where there is more to the side. */
export function OpenableTable({ className, label, opens, children }: { className: string; label: string; opens: boolean; children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  const [more, setMore] = useState(false);
  useLayoutEffect(() => {
    const element = box.current;
    if (!element) return undefined;
    const measure = () => setMore(element.scrollWidth > element.clientWidth + 1);
    measure();
    if (typeof ResizeObserver === 'undefined') return undefined;
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    if (element.firstElementChild) observer.observe(element.firstElementChild);
    return () => observer.disconnect();
  }, []);
  const hint = [opens && 'Tap a row for details', more && (opens ? 'swipe for more' : 'Swipe for more')].filter(Boolean).join(', ');
  return (
    <>
      <div ref={box} className={className} role="region" aria-label={label} tabIndex={more ? 0 : undefined}>
        {children}
      </div>
      {hint && <SwipeHint>{hint}</SwipeHint>}
    </>
  );
}
