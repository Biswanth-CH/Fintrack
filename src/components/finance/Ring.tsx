import type { ReactNode } from 'react';
import { formatPercent } from '../../domain/plans';

/** Circular progress with the percentage inside. */
export function Ring({ basisPoints, label, size = 72, tone = 'goal', children }: { basisPoints: number; label: string; size?: number; tone?: 'goal' | 'ok' | 'near' | 'over' | 'none'; children?: ReactNode }) {
  const stroke = size >= 100 ? 10 : 7;
  const radius = (size - stroke) / 2;
  const length = 2 * Math.PI * radius;
  const filled = Math.max(0, Math.min(1, basisPoints / 10_000));
  return (
    <span className={`ring ring--${tone}`} style={{ width: size, height: size }} role="img" aria-label={label}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden="true">
        <circle className="ring__track" cx={size / 2} cy={size / 2} r={radius} strokeWidth={stroke} fill="none" />
        {filled > 0 && (
          <circle
            className="ring__fill"
            cx={size / 2}
            cy={size / 2}
            r={radius}
            strokeWidth={stroke}
            fill="none"
            strokeLinecap="round"
            strokeDasharray={length}
            strokeDashoffset={length * (1 - filled)}
            style={{ ['--ring-length' as string]: length }}
            transform={`rotate(-90 ${size / 2} ${size / 2})`}
          />
        )}
      </svg>
      <span className="ring__value" aria-hidden="true">
        {children ?? formatPercent(basisPoints)}
      </span>
    </span>
  );
}
