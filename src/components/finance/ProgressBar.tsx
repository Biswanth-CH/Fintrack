/** A thin progress bar; `basisPoints` 0–10000 (values above are shown full). */
export function ProgressBar({ basisPoints, tone = 'ok', label }: { basisPoints: number; tone?: 'ok' | 'near' | 'over' | 'goal' | 'none'; label: string }) {
  const width = Math.max(0, Math.min(10000, basisPoints)) / 100;
  return (
    <div className={`progress progress--${tone}`} role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(basisPoints / 100)}>
      <span className="progress__fill" style={{ width: `${width}%` }} />
    </div>
  );
}
