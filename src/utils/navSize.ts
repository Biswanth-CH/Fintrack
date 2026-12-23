export interface NavScroll {
  top: number;
  /** Where the scroll last changed direction. */
  turn: number;
  compact: boolean;
}

/** Scrolled this far down before the bar shrinks, and this far up before it grows: no flicker from a resting finger. */
const SHRINK_AFTER = 24;
const GROW_AFTER = 12;
/** Close enough to either end of the page to count as there. */
const EDGE = 24;
/** Further than a finger moves between two events: the page was put somewhere, not scrolled. */
const JUMP = 600;

export function nextNavSize(previous: NavScroll, top: number, end: number, still = false): NavScroll {
  if (still || top <= EDGE || top >= end - EDGE || Math.abs(top - previous.top) > JUMP) return { top, turn: top, compact: false };
  const down = top > previous.top;
  const turned = down ? previous.top < previous.turn : previous.top > previous.turn;
  const turn = turned ? previous.top : previous.turn;
  const compact = down && top - turn > SHRINK_AFTER ? true : !down && turn - top > GROW_AFTER ? false : previous.compact;
  return { top, turn, compact };
}
