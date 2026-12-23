/** The engraving on a cash account's note: fine waves, a security strip, the currency's symbol in a rosette and in the corners. */

const point = (x: number, y: number) => `${x.toFixed(1)} ${y.toFixed(1)}`;

/** A closed wavy ring; several turned against each other make the lace of a banknote. */
function ring(radius: number, depth: number, petals: number, turn: number): string {
  const steps = petals * 10;
  const points = Array.from({ length: steps }, (_, i) => {
    const angle = (i / steps) * Math.PI * 2;
    const r = radius + depth * Math.cos(petals * angle + turn);
    return point(Math.cos(angle) * r, Math.sin(angle) * r);
  });
  return `M${points.join('L')}Z`;
}

function wave(y: number, shift: number): string {
  return `M${Array.from({ length: 41 }, (_, i) => point(i * 9, y + Math.sin(i * 0.55 + shift) * 7)).join('L')}`;
}

const ROSETTE = [0, 1, 2, 3].map((turn) => ring(33, 8, 12, (turn * Math.PI) / 2)).join('') + [0, 1, 2].map((turn) => ring(22, 3.5, 16, (turn * Math.PI * 2) / 3)).join('');
const WAVES = Array.from({ length: 16 }, (_, i) => wave(10 + i * 11, i * 0.45)).join('');

export function NotePrint({ symbol }: { symbol: string }) {
  return (
    <span className="note-print" aria-hidden="true">
      <svg className="note-print__waves" viewBox="0 0 360 180" preserveAspectRatio="xMidYMid slice">
        <path d={WAVES} />
      </svg>
      <span className="note-print__strip" />
      <svg className="note-print__rosette" viewBox="-44 -44 88 88">
        <path d={ROSETTE} />
        <circle r="17" />
        <text textAnchor="middle" dominantBaseline="central" fontSize={symbol.length > 1 ? 12 : 23}>
          {symbol}
        </text>
      </svg>
      <span className="note-print__corner">{symbol}</span>
      <span className="note-print__corner note-print__corner--top">{symbol}</span>
    </span>
  );
}
