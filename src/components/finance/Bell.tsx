import { useId } from 'react';

/** A bell on a small steel bracket, in the chosen colour. It swings once when there is something new. Only looked at, never read out. */
export function Bell({ ringing = false }: { ringing?: boolean }) {
  const id = useId().replace(/:/g, '');
  return (
    <svg className={`bell${ringing ? ' bell--ringing' : ''}`} viewBox="0 0 96 104" aria-hidden="true" data-testid="bell">
      <defs>
        <linearGradient id={`${id}-metal`} x1="0" x2="1" y1="0" y2="0.25">
          <stop offset="0" className="bell__shade" />
          <stop offset="0.3" className="bell__light" />
          <stop offset="0.6" className="bell__tone" />
          <stop offset="1" className="bell__shade" />
        </linearGradient>
      </defs>
      <g className="bell__swing">
        <ellipse className="bell__ring" cx="48" cy="17" rx="7.5" ry="8.5" />
        <circle className="bell__clapper" cx="48" cy="89" r="8" />
        <path d="M48 23C31 23 24 36 23 52C22 66 18 71 13 77C10 81 12 85 17 85H79C84 85 86 81 83 77C78 71 74 66 73 52C72 36 65 23 48 23Z" fill={`url(#${id}-metal)`} />
        <path className="bell__band" d="M20 72C36 77 60 77 76 72" />
        <path className="bell__rim" d="M14 81.5C34 86 62 86 82 81.5" />
        <path className="bell__glint" d="M35 34C31 40 30 48 29.5 57" />
      </g>
      <rect className="bell__bracket" x="32" y="1" width="32" height="10" rx="4" />
    </svg>
  );
}
