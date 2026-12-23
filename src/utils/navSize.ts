/** The tab bar's size: tied to the scroll while the page moves, on a spring for everything else. */

/** Smallest and largest drawn size. The largest still fits a 320px screen. */
export const NAV_SMALL = 0.82;
export const NAV_TOUCHED = 1.04;
const NAV_LARGEST = 1.055;

/** Scrolled this far down before the bar starts to shrink, and this far up before it grows. */
const SHRINK_AFTER = 24;
const GROW_AFTER = 12;
/** Scrolling this many px takes it from full to small, and back. */
const RANGE = 140;
/** Over the last stretch of a page it grows back, so it is full size on arrival. */
const END_RANGE = 90;
/** A page with less to scroll than this keeps the full size. */
const SHORT_PAGE = 160;
/** Further than a finger moves between two events: the page was put somewhere, not scrolled. */
const JUMP = 600;
/** This far from the end before arriving there counts as arriving again. */
const REARM = 24;

export interface NavScroll {
  top: number;
  end: number;
  /** Where the scroll last changed direction. */
  turn: number;
  /** 0 is full size, 1 is small. */
  small: number;
  armed: boolean;
  /** The last few positions, for the speed on arrival. */
  trail: readonly { top: number; at: number }[];
}

export const NAV_START: NavScroll = { top: 0, end: 0, turn: 0, small: 0, armed: false, trail: [] };

/** Full size, counting from here. */
export function navRest(top: number, end: number, at: number): NavScroll {
  return { top, end, turn: top, small: 0, armed: top < end - REARM, trail: [{ top, at }] };
}

/** Speed in px per ms over the last moments of the trail. */
function trailSpeed(trail: NavScroll['trail']): number {
  const last = trail[trail.length - 1];
  const first = trail[0];
  return last && first && last.at > first.at ? (last.top - first.top) / (last.at - first.at) : 0;
}

/** The next state after a scroll event, and the speed (px per ms) if it has just reached the end. */
export function navScroll(previous: NavScroll, rawTop: number, end: number, at: number): { state: NavScroll; arrival: number | null } {
  // iOS can report positions past both ends while the page springs back: those are the ends.
  const top = Math.max(0, Math.min(end, rawTop));
  const step = top - previous.top;
  if (Math.abs(step) > JUMP) return { state: navRest(top, end, at), arrival: null };

  const turned = step > 0 ? previous.top < previous.turn : step < 0 && previous.top > previous.turn;
  const turn = turned ? previous.top : previous.turn;
  // Only the part of this step beyond the first few px counts, so the size starts moving without a jump.
  const beyond = step > 0 ? Math.min(step, top - turn - SHRINK_AFTER) : Math.min(-step, turn - top - GROW_AFTER);
  const moved = Math.max(0, beyond) / RANGE;
  const wanted = Math.max(0, Math.min(1, previous.small + (step > 0 ? moved : -moved)));
  const there = top >= end - 1.5;
  const room = there || end < SHORT_PAGE ? 0 : Math.min(1, top / RANGE, (end - top) / END_RANGE);
  const small = Math.min(wanted, room);

  const trail = [...previous.trail.filter((point, index, all) => at - point.at <= 80 || index >= all.length - 2), { top, at }];
  // The page itself became shorter: nobody scrolled into its end.
  const arrived = there && previous.armed && step > 0 && end >= previous.end - 1;
  // The last step is cut short by the end, so the steps before it tell the speed.
  const arrival = arrived ? Math.max(trailSpeed(trail.slice(0, -1)), trailSpeed(trail.slice(-2))) : null;
  return { state: { top, end, turn, small, armed: there ? false : previous.armed || top < end - REARM, trail }, arrival };
}

export const navScale = (small: number) => 1 - (1 - NAV_SMALL) * small;

/** How far past full size it swings: next to nothing when arriving slowly, levelling off for a hard flick. */
export function bounceSize(speed: number): number {
  return speed <= 0.1 ? 0 : 0.05 * (1 - Math.exp(-(speed - 0.1) / 1.4));
}

export interface Spring {
  size: number;
  /** Per second. */
  speed: number;
}

/** Stiffness (per second) and damping: `follow` sticks to the scroll, `settle` takes about 250 ms, `bounce` swings. */
export const FEEL = { follow: [60, 1], settle: [24, 1], bounce: [24, 0.42] } as const;
export type Feel = keyof typeof FEEL;

/** Moves the spring on by `ms`. Small fixed steps, so it looks the same at 30, 60 and 120 frames a second. */
export function springStep(spring: Spring, target: number, feel: Feel, ms: number): Spring {
  const [stiffness, damping] = FEEL[feel];
  let { size, speed } = spring;
  const steps = Math.max(1, Math.ceil(ms / 2));
  const dt = ms / steps / 1000;
  for (let i = 0; i < steps; i += 1) {
    speed += (stiffness * stiffness * (target - size) - 2 * damping * stiffness * speed) * dt;
    size += speed * dt;
  }
  return { size: Math.min(NAV_LARGEST, size), speed: size > NAV_LARGEST ? 0 : speed };
}

/** The push that makes it swing exactly `past` beyond full size, from wherever it is now. */
export function bounceFrom(spring: Spring, past: number): Spring {
  const peak = (speed: number) => {
    let now: Spring = { size: spring.size, speed };
    let highest = now.size;
    for (let ms = 0; ms < 240; ms += 4) {
      now = springStep(now, 1, 'bounce', 4);
      highest = Math.max(highest, now.size);
    }
    return highest - 1;
  };
  let low = 0;
  let high = 8;
  for (let i = 0; i < 14; i += 1) {
    const middle = (low + high) / 2;
    if (peak(middle) < past) low = middle;
    else high = middle;
  }
  return { size: spring.size, speed: low };
}
