import { haptic } from './haptics';
import { prefersReducedMotion } from './motion';

/**
 * One-shot full-screen effects (reused from GymTrack).
 *  - 'party': confetti that bursts from the button and rains down. Income and transfers saved, a goal
 *    reached, a month kept within budget.
 *  - 'petals': rose petals that drift down with a slow sway. An expense saved.
 * On a throwaway layer that ignores touches, so the next screen is usable at once. With reduced motion
 * there is only the haptic tick and the message the screen shows anyway.
 */

export type CelebrationKind = 'party' | 'petals';

const PARTY_COLOURS = ['var(--color-brand)', '#ffd84d', '#ff6b9a', '#6bd5ff', '#b28cff', '#ffffff'];
const PETAL_COLOURS = ['#c2185b', '#d81b60', '#ad1457', '#e57399', '#8e0038'];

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

export function petalPlan(count: number, random: () => number = Math.random) {
  return Array.from({ length: count }, (_, index) => ({
    index,
    startX: random(),
    drift: (random() - 0.5) * 160,
    sway: 18 + random() * 34,
    spin: (random() - 0.5) * 540,
    size: 12 + random() * 12,
    delay: random() * 1400,
    duration: 2600 + random() * 1600,
  }));
}

export function celebrate(kind: CelebrationKind = 'party', origin?: Element | null): void {
  haptic(kind === 'party' ? 'complete' : 'success');
  if (typeof document === 'undefined' || prefersReducedMotion()) return;
  activeLayer?.remove();

  const layer = document.createElement('div');
  layer.className = `celebration celebration--${kind}`;
  layer.setAttribute('aria-hidden', 'true');
  document.body.appendChild(layer);
  activeLayer = layer;

  const vw = window.innerWidth;
  const vh = window.innerHeight;
  let longest = 0;

  if (kind === 'party') {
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
  } else {
    layer.classList.add('is-dimmed');
    for (const p of petalPlan(26)) {
      const petal = document.createElement('i');
      petal.className = 'celebration__petal';
      const colour = PETAL_COLOURS[p.index % PETAL_COLOURS.length];
      petal.style.cssText = `left:${p.startX * vw}px;top:-40px;width:${p.size}px;height:${p.size * 1.25}px;--petal:${colour}`;
      layer.appendChild(petal);
      const fall = vh + 80;
      const steps = 6;
      const frames: Keyframe[] = [];
      for (let i = 0; i <= steps; i += 1) {
        const t = i / steps;
        frames.push({
          transform: `translate(${p.drift * t + Math.sin(t * Math.PI * 3) * p.sway}px, ${fall * t}px) rotate(${p.spin * t}deg) rotateX(${Math.sin(t * Math.PI * 2) * 55}deg)`,
          opacity: t < 0.08 ? t / 0.08 : t > 0.85 ? (1 - t) / 0.15 : 1,
        });
      }
      petal.animate(frames, { duration: p.duration, delay: p.delay, easing: 'linear', fill: 'both' });
      longest = Math.max(longest, p.duration + p.delay);
    }
  }

  window.setTimeout(() => {
    layer.classList.add('is-leaving');
    window.setTimeout(() => {
      layer.remove();
      if (activeLayer === layer) activeLayer = null;
    }, 400);
  }, longest + 100);
}
