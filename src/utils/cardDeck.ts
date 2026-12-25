export interface DeckPlace {
  x: number;
  y: number;
  scale: number;
  turn: number;
  /** How clearly the card's text shows. */
  content: number;
  visible: number;
  layer: number;
}

/** Where cards rest behind the one in front, as far as they show at its side. */
const REST = [
  { x: 0, scale: 1 },
  { x: 48, scale: 0.9 },
  { x: 72, scale: 0.82 },
  { x: 72, scale: 0.76 },
];
/** How far two cards move apart while they change places, so neither slides through the other. */
const APART_PX = 84;
const LIFT_PX = 8;
const TILT_DEG = 4;

const between = (a: number, b: number, t: number): number => a + (b - a) * t;

/**
 * The place of a card in the stack. `offset` is how many cards it is from the front: 0 in front, 1 the
 * next, -1 the one before. Half way, the card is out at the side, lifted and tilted a little, like one
 * picked up by hand.
 */
export function placeInDeck(offset: number): DeckPlace {
  const far = Math.min(Math.abs(offset), REST.length - 1);
  const side = offset < 0 ? -1 : 1;
  const step = Math.min(Math.floor(far), REST.length - 2);
  const [near, next, part] = [REST[step]!, REST[step + 1]!, far - step];
  const air = far < 1 ? Math.sin(Math.PI * far) : 0;
  return {
    x: side * (between(near.x, next.x, part) + APART_PX * air),
    y: -LIFT_PX * air,
    scale: between(near.scale, next.scale, part) + 0.03 * air,
    turn: side * TILT_DEG * air,
    content: Math.max(0.15, 1 - 0.85 * far),
    visible: far <= 2 ? 1 : Math.max(0, 3 - far),
    layer: 10 - Math.round(far * 2),
  };
}
