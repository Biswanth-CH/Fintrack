import { haptic } from './haptics';
import { prefersReducedMotion } from './motion';

/**
 * Confetti that bursts from the button and rains down, once (reused from GymTrack), when a new transaction is
 * saved, a goal is reached or a month stays within budget.
 * On a throwaway layer that ignores touches, so the next screen is usable at once. With reduced motion
 * there is only the haptic tick and the message the screen shows anyway.
 */

const PARTY_COLOURS = ['var(--color-brand)', '#ffd84d', '#ff6b9a', '#6bd5ff', '#b28cff', '#ffffff'];

let activeLayer: HTMLDivElement | null = null;

/** Random by default; pass a seeded random for repeatable tests. */
export function confettiPlan(count: number, random: () => number = Math.random) {
  return Array.from({ length: count }, (_, index) => {
    const angle = -Math.PI / 2 + (random() - 0.5) * Math.PI * 0.95; // mostly an upward fan
    const speed = 260 + random() * 340;
    return {
      index,
      dx: Math.cos(angle) * speed,
      dy: Math.sin(angle) * speed,
      fall: 420 + random() * 380,
      spin: (random() - 0.5) * 1440,
      size: 6 + random() * 7,
      delay: random() * 160,
      duration: 2100 + random() * 1000,
      round: random() < 0.3,
    };
  });
}

export function celebrate(origin?: Element | null): void {
  haptic('complete');
  if (typeof document === 'undefined' || prefersReducedMotion()) return;
  activeLayer?.remove();

  const layer = document.createElement('div');
  layer.className = 'celebration';
  layer.setAttribute('aria-hidden', 'true');
  document.body.appendChild(layer);
  activeLayer = layer;

  const vw = window.innerWidth;
  const vh = window.innerHeight;
  let longest = 0;

  const box = origin?.getBoundingClientRect();
  const ox = box ? box.left + box.width / 2 : vw / 2;
  const oy = box ? box.top + box.height / 2 : vh * 0.4;
  for (const p of confettiPlan(70)) {
    const piece = document.createElement('i');
    piece.className = 'celebration__confetti';
    piece.style.cssText = `left:${ox}px;top:${oy}px;width:${p.size}px;height:${p.round ? p.size : p.size * 0.45}px;background:${PARTY_COLOURS[p.index % PARTY_COLOURS.length]};border-radius:${p.round ? '50%' : '2px'}`;
    layer.appendChild(piece);
    piece.animate(
      [
        { transform: 'translate(-50%,-50%) translate(0,0) rotate(0deg) scale(0.4)', opacity: 1 },
        { transform: `translate(-50%,-50%) translate(${p.dx * 0.8}px,${p.dy * 0.8}px) rotate(${p.spin * 0.4}deg) scale(1)`, opacity: 1, offset: 0.28 },
        { transform: `translate(-50%,-50%) translate(${p.dx}px,${p.dy + p.fall}px) rotate(${p.spin}deg) scale(0.9)`, opacity: 0 },
      ],
      { duration: p.duration, delay: p.delay, easing: 'cubic-bezier(0.2, 0.7, 0.3, 1)', fill: 'both' },
    );
    longest = Math.max(longest, p.duration + p.delay);
  }

  window.setTimeout(() => {
    layer.classList.add('is-leaving');
    window.setTimeout(() => {
      layer.remove();
      if (activeLayer === layer) activeLayer = null;
    }, 400);
  }, longest + 100);
}
