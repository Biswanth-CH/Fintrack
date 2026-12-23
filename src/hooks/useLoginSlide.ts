import { useEffect } from 'react';
import { slideInLogin } from '../lib/loginSlide';

/** Longer than this nobody waits for the numbers: the loading screen slides in. */
const PATIENCE_MS = 2000;

/** After a switch of login, brings the screen in once it is `ready`. Does nothing on any other start. */
export function useLoginSlide(ready: boolean): void {
  useEffect(() => {
    // Two frames, so what slides in has been drawn.
    let frame = 0;
    const next = () => {
      frame = requestAnimationFrame(() => (frame = requestAnimationFrame(slideInLogin)));
    };
    const timer = window.setTimeout(next, ready ? 0 : PATIENCE_MS);
    return () => {
      window.clearTimeout(timer);
      cancelAnimationFrame(frame);
    };
  }, [ready]);
}
