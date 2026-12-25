export interface DeckPlace {
  x: number;
  y: number;
  scale: number;
  turn: number;
  /** How clearly the whole card shows, and the short label a card at the side has instead. */
  content: number;
  side: number;
  visible: number;
  layer: number;
}

export interface DeckSize {
  /** The card in front. */
  card: number;
  /** Free room at each side of it. */
  room: number;
}

/** What the card after the next one shows at the edge. */
const EDGE_PX = 8;
const BEHIND = [1, 0.9, 0.82, 0.76];
const LIFT_PX = 6;
const TILT_DEG = 3;

const between = (a: number, b: number, t: number): number => a + (b - a) * t;
const limit = (value: number): number => Math.min(1, Math.max(0, value));

/** How much of the card beside the front one can be seen. */
export const sideRoom = ({ room }: DeckSize): number => Math.max(0, room - EDGE_PX);

/**
 * The place of a card in the stack. `offset` is how many cards it is from the front: 0 in front, 1 the
 * next, -1 the one before. The neighbours reach out far enough to be read and tapped. Half way, the card
 * is out at the side, lifted and tilted a little, like one picked up by hand.
 */
export function placeInDeck(offset: number, size: DeckSize): DeckPlace {
  const far = Math.min(Math.abs(offset), BEHIND.length - 1);
  const side = offset < 0 ? -1 : 1;
  const step = Math.min(Math.floor(far), BEHIND.length - 2);
  const part = far - step;
  /** Where the outer edge of a card is, from the middle of the stack. */
  const reach = [size.card / 2, size.card / 2 + sideRoom(size), size.card / 2 + size.room, size.card / 2 + size.room];
  const rest = (i: number) => reach[i]! - (size.card * BEHIND[i]!) / 2;
  const air = far < 1 ? Math.sin(Math.PI * far) : 0;
  // Two cards change places without sliding through each other.
  const apart = Math.max(0, (size.card - rest(1)) / 2);
  return {
    x: side * (between(rest(step), rest(step + 1), part) + apart * air),
    y: -LIFT_PX * air,
    scale: between(BEHIND[step]!, BEHIND[step + 1]!, part) + 0.02 * air,
    turn: side * TILT_DEG * air,
    content: limit(1.25 - 1.7 * far),
    side: far <= 1 ? limit(far * 4 - 3) : limit(3 - far * 2),
    visible: far <= 2 ? 1 : Math.max(0, 3 - far),
    layer: 10 - Math.round(far * 2),
  };
}

/** From here on a swipe counts, as a part of a card, or as cards per second. */
const COUNTS = 0.25;
const FLICK = 1;

/** Where the stack is under a finger: at most one card from where the swipe began, a little give after that. */
export function dragPlace(start: number, wanted: number, last: number): number {
  const low = Math.max(0, start - 1);
  const high = Math.min(last, start + 1);
  return wanted < low ? low + (wanted - low) * 0.15 : wanted > high ? high + (wanted - high) * 0.15 : wanted;
}

/** The card a swipe ends on. One swipe is one card, however long or hard it was. */
export function swipeEnd(start: number, at: number, speed: number, last: number): number {
  const moved = at - start;
  const way = Math.sign(moved);
  const counts = Math.abs(speed) > FLICK ? Math.sign(speed) === way : Math.abs(moved) >= COUNTS;
  return Math.min(last, Math.max(0, start + (counts ? way : 0)));
}
