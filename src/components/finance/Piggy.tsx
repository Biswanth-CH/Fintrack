import { formatPercent } from '../../domain/plans';

const BODY = 'M10 38a31 24 0 1 1 62 0a31 24 0 1 1 -62 0ZM66 31h10a5 5 0 0 1 5 5v6a5 5 0 0 1 -5 5h-10ZM22 52h12v14a2 2 0 0 1 -2 2h-8a2 2 0 0 1 -2 -2ZM49 52h12v14a2 2 0 0 1 -2 2h-8a2 2 0 0 1 -2 -2Z';
const TOP = 14;
const FLOOR = 68;

/** A piggy bank, as full as the goal is. Shows its percentage below with `figure`. */
export function Piggy({ basisPoints, size = 64, label, figure = false }: { basisPoints: number; size?: number; /** For screen readers. Left out where the words beside it say the same. */ label?: string; figure?: boolean }) {
  const level = FLOOR - ((FLOOR - TOP) * Math.max(0, Math.min(10_000, basisPoints))) / 10_000;
  return (
    <span className="piggy" style={{ width: size }} role={label ? 'img' : undefined} aria-label={label} aria-hidden={label ? undefined : true}>
      <svg viewBox="0 0 88 70">
        <circle className="piggy__coin" cx="42" cy="8" r="7.5" />
        <circle className="piggy__coin-face" cx="42" cy="8" r="4.8" />
        <path className="piggy__tail" d="M11 34c-6 0 -8 -7 -3 -8s5 6 -1 6" />
        <path className="piggy__empty" d={BODY} />
        {/* The full part: the same shape, seen through a window that starts at its level. */}
        {level < FLOOR && (
          <svg x="0" y={level} width="88" height={FLOOR - level} viewBox={`0 ${level} 88 ${FLOOR - level}`}>
            <path className="piggy__full" d={BODY} />
          </svg>
        )}
        <path className="piggy__shade" d="M11 43C16 55 28 58 41 58S66 55 71 43C69 56 57 62 41 62S13 56 11 43Z" />
        <ellipse className="piggy__light" cx="28" cy="25" rx="11" ry="4.5" transform="rotate(-24 28 25)" />
        <path className="piggy__ear" d="M52 19L64 9Q68 19 64 27Z" />
        <path className="piggy__slot" d="M34 15.5h16" />
        <circle className="piggy__eye" cx="64" cy="33" r="2" />
        <path className="piggy__snout" d="M74 37v4M78 37v4" />
      </svg>
      {figure && <span className="piggy__figure" aria-hidden="true">{formatPercent(basisPoints)}</span>}
    </span>
  );
}
