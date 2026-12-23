import type { ReactNode } from 'react';

type SwipeHintProps =
  /** What is swiped left on this screen: "transaction", "card"… */
  | { on: string; children?: undefined }
  /** Any other gesture, in its own words. */
  | { on?: undefined; children: ReactNode };

/** One quiet line wherever a swipe or a slide does something, naming what to swipe on that screen. */
export function SwipeHint({ on, children }: SwipeHintProps) {
  return (
    <p className="swipe-hint" data-testid="swipe-hint">
      {on === undefined ? children : `Swipe left on the ${on} for more actions`}
    </p>
  );
}
