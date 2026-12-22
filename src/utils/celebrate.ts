import { haptic } from './haptics';
import { prefersReducedMotion } from './motion';

/**
 * A short confetti burst for real milestones: a goal reached, a month kept within budget. Not for
 * everyday saves. Paints on its own layer that ignores touches and removes itself. With reduced
 * motion there is only the haptic tick and the message the screen shows anyway.
 */
const COLOURS = ['#c6f432', '#34d399', '#338ced', '#ffc14d', '#e76624', '#ffffff'];
const PIECES = 56;

export function celebrate(): void {
  haptic('complete');
  if (prefersReducedMotion() || typeof document === 'undefined' || document.querySelector('.confetti')) return;
  const layer = document.createElement('div');
  layer.className = 'confetti';
  layer.setAttribute('aria-hidden', 'true');
  const { innerWidth: width, innerHeight: height } = window;
  let longest = 0;
  for (let index = 0; index < PIECES; index += 1) {
    const piece = document.createElement('i');
    piece.style.background = COLOURS[index % COLOURS.length] ?? '#fff';
    if (index % 3 === 0) piece.style.borderRadius = '50%';
    layer.appendChild(piece);
    const angle = -Math.PI / 2 + (Math.random() - 0.5) * 2.2;
    const force = height * (0.22 + Math.random() * 0.26);
    const x = Math.cos(angle) * force * (width > 600 ? 1.1 : 0.7);
    const y = Math.sin(angle) * force;
    const spin = (Math.random() - 0.5) * 1080;
    const duration = 1300 + Math.random() * 700;
    longest = Math.max(longest, duration);
    piece.animate?.(
      [
        { transform: 'translate3d(0, 0, 0) rotate(0deg)', opacity: 1, easing: 'cubic-bezier(0.1, 0.7, 0.3, 1)' },
        { transform: `translate3d(${x}px, ${y}px, 0) rotate(${spin * 0.5}deg)`, opacity: 1, offset: 0.38, easing: 'cubic-bezier(0.5, 0, 0.9, 0.6)' },
        { transform: `translate3d(${x * 1.35}px, ${height * 0.42}px, 0) rotate(${spin}deg)`, opacity: 0 },
      ],
      { duration, fill: 'forwards' },
    );
  }
  document.body.appendChild(layer);
  window.setTimeout(() => layer.remove(), longest + 60);
}
