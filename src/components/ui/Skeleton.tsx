import { CardArt, CardChip } from '../finance/CardArt';
/**
 * Loading skeletons. GymTrack shows an empty quiet page while loading; FinTrack's screens are
 * card-heavy, so it shows card-shaped shimmer blocks in the page's layout instead. The shimmer
 * stops under reduced motion. Screen readers hear "Loading" once.
 */

export function SkeletonBlock({ height = 16, width = '100%', radius }: { height?: number; width?: number | string; radius?: number }) {
  return <span className="skeleton" style={{ height, width, borderRadius: radius }} aria-hidden="true" />;
}

export type SkeletonVariant = 'dashboard' | 'list' | 'page';

export function SkeletonScreen({ variant = 'page', label = 'Loading…' }: { variant?: SkeletonVariant; label?: string }) {
  return (
    <div className="page skeleton-page" role="status" aria-live="polite" aria-busy="true" data-testid={`skeleton-${variant}`}>
      <span className="visually-hidden">{label}</span>
      {variant === 'dashboard' && (
        <>
          <div className="card skeleton-card card--wallet">
            <CardArt kind="wallet" />
            <SkeletonBlock height={12} width="40%" />
            <SkeletonBlock height={32} width="70%" />
          </div>
          <div className="metric-grid">
            <div className="card skeleton-card card--art metric--income"><CardArt kind="rise" /><SkeletonBlock height={12} width="60%" /><SkeletonBlock height={20} width="80%" /></div>
            <div className="card skeleton-card card--art metric--expense"><CardArt kind="fall" /><SkeletonBlock height={12} width="60%" /><SkeletonBlock height={20} width="80%" /></div>
          </div>
        </>
      )}
      {/* The same cards they turn into. */}
      {variant === 'dashboard' && (
        <>
          <div className="card skeleton-card card--pad">
            <CardArt kind="pad" />
            <SkeletonBlock height={16} width="40%" />
            <SkeletonBlock height={56} />
            <SkeletonBlock height={56} />
          </div>
          <div className="card skeleton-card card--credit">
            <CardArt kind="credit" />
            <SkeletonBlock height={16} width="40%" />
            <CardChip />
            <SkeletonBlock height={16} width="70%" />
          </div>
          <div className="metric-grid">
            <div className="card skeleton-card card--piggy"><CardArt kind="piggy" /><SkeletonBlock height={12} width="60%" /><SkeletonBlock height={20} width="80%" /></div>
            <div className="card skeleton-card card--month"><CardArt kind="month" /><SkeletonBlock height={12} width="60%" /><SkeletonBlock height={20} width="80%" /></div>
          </div>
        </>
      )}
      {variant === 'list' &&
        [0, 1, 2, 3].map((row) => (
          <div key={row} className="card skeleton-row">
            <SkeletonBlock height={40} width={40} radius={8} />
            <div className="skeleton-row__text">
              <SkeletonBlock height={12} width="55%" />
              <SkeletonBlock height={12} width="35%" />
            </div>
            <SkeletonBlock height={16} width={64} />
          </div>
        ))}
    </div>
  );
}

/** Placeholder rows the same height as real transaction / account rows (inside a card). */
export function SkeletonRows({ rows = 4 }: { rows?: number }) {
  return (
    <div className="list" role="status" aria-label="Loading">
      {Array.from({ length: rows }, (_, row) => (
        <div key={row} className="tx-row">
          <SkeletonBlock height={40} width={40} radius={8} />
          <div className="skeleton-row__text">
            <SkeletonBlock height={16} width="60%" />
            <SkeletonBlock height={12} width="40%" />
            <SkeletonBlock height={12} width="25%" />
          </div>
          <SkeletonBlock height={16} width={72} />
        </div>
      ))}
    </div>
  );
}
