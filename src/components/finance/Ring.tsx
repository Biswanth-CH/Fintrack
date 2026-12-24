import type { ReactNode } from 'react';
import { formatPercent } from '../../domain/plans';

/** Circular progress with the percentage inside: a groove, what is used rising a little out of it, and a red pin where it ends. */
export function Ring({ basisPoints, label, size = 72, tone = 'goal', children }: { basisPoints: number; label: string; size?: number; tone?: 'goal' | 'ok' | 'near' | 'over' | 'none'; children?: ReactNode }) {
  const stroke = size >= 100 ? 10 : 7;
  const radius = (size - stroke) / 2;
  const filled = Math.max(0, Math.min(1, basisPoints / 10_000));
  const angle = filled * 2 * Math.PI;
  const pin = { x: size / 2 + radius * Math.sin(angle), y: size / 2 - radius * Math.cos(angle) };
  const groove = radius + stroke / 2 - 0.75;
  const arc = (r: number) => ({ cx: size / 2, cy: size / 2, r, fill: 'none', strokeLinecap: 'round' as const, pathLength: 100, strokeDasharray: 100, strokeDashoffset: 100 * (1 - filled), transform: `rotate(-90 ${size / 2} ${size / 2})` });
  return (
    <span className={`ring ring--${tone}`} style={{ width: size, height: size }} role="img" aria-label={label}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden="true">
        <circle className="ring__track" cx={size / 2} cy={size / 2} r={radius} strokeWidth={stroke} fill="none" />
        <circle className="ring__groove" cx={size / 2} cy={size / 2} r={groove} fill="none" />
        {filled > 0 && (
          <>
            <circle className="ring__fill" strokeWidth={stroke} {...arc(radius)} />
            <circle className="ring__shine" {...arc(radius + stroke / 4)} />
          </>
        )}
        {filled > 0 && filled < 1 && (
          <g className="ring__pin">
            <circle cx={pin.x} cy={pin.y} r={stroke * 0.42} />
            <circle className="ring__pin-light" cx={pin.x - 1} cy={pin.y - 1.2} r={stroke * 0.13} />
          </g>
        )}
      </svg>
      <span className="ring__value" aria-hidden="true">
        {children ?? formatPercent(basisPoints)}
      </span>
    </span>
  );
}
