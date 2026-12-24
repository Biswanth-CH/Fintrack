const TREND = {
  rise: 'M0 34C10 32 14 26 24 27S38 31 48 22S64 17 74 13S90 8 100 3',
  fall: 'M0 4C10 6 14 13 24 12S38 9 48 18S64 23 74 27S90 31 100 36',
};

/** Drawn behind what a Home card says: what it is about, as a thing. Only looked at, never read out. */
export function CardArt({ kind, day, level = 0 }: { kind: 'piggy' | 'bill' | 'wallet' | 'rise' | 'fall' | 'both' | 'folder' | 'credit' | 'pad' | 'month'; /** The day of the month that is ringed, for `month`. */ day?: number; /** How full it is, for `piggy`: 0 to 10000. */ level?: number }) {
  return (
    <span className={`card-art card-art--${kind}`} aria-hidden="true">
      {kind === 'bill' && (
        <span className="card-art__bill" />
      )}
      {kind === 'wallet' && (
        <>
          <span className="card-art__back" />
          <span className="card-art__slip" />
          <span className="card-art__slip" />
          <span className="card-art__front" />
          <span className="card-art__clasp" />
        </>
      )}
      {/* A mood, not figures: no axis, and the same every month. */}
      {(kind === 'rise' || kind === 'fall') && (
        <svg viewBox="0 0 100 40" preserveAspectRatio="none">
          <path className="card-art__area" d={`${TREND[kind]}V40H0Z`} />
          <path className="card-art__line" d={TREND[kind]} />
        </svg>
      )}
      {kind === 'piggy' && (
        <>
          <span className="card-art__coin" />
          <span className="card-art__leg" />
          <span className="card-art__leg" />
          <span className="card-art__body">
            <span className="card-art__fill" style={{ height: `${Math.max(0, Math.min(10_000, level)) / 100}%` }} />
            <span className="card-art__coin-slot" />
          </span>
          <svg className="card-art__ear" viewBox="0 0 26 30">
            <path d="M2 24L20 2Q27 15 21 28Z" />
          </svg>
          <span className="card-art__eye" />
          <span className="card-art__snout" />
        </>
      )}
      {kind === 'both' && (
        <svg viewBox="0 0 100 40" preserveAspectRatio="none">
          {(['rise', 'fall'] as const).map((each) => (
            <g key={each} className={`card-art__trend--${each}`}>
              <path className="card-art__area" d={`${TREND[each]}V40H0Z`} />
              <path className="card-art__line" d={TREND[each]} />
            </g>
          ))}
        </svg>
      )}
      {kind === 'folder' && (
        <>
          <span className="card-art__tab" />
          <span className="card-art__slip" />
          <span className="card-art__front" />
        </>
      )}
      {kind === 'pad' && (
        <>
          <span className="card-art__sheet" />
          <span className="card-art__sheet" />
          <span className="card-art__sheet" />
          <span className="card-art__clip" />
        </>
      )}
      {kind === 'month' && (
        <>
          <span className="card-art__sheet" />
          <span className="card-art__sheet" />
          <span className="card-art__binding" />
        <svg viewBox="0 0 112 80">
          {Array.from({ length: 31 }, (_, index) => (
            <circle key={index} className={index + 1 === day ? 'card-art__day' : 'card-art__dot'} cx={8 + (index % 7) * 16} cy={8 + Math.floor(index / 7) * 16} r={index + 1 === day ? 6 : 2.5} />
          ))}
        </svg>
        </>
      )}
    </span>
  );
}

/** The chip of a credit card, and its sign for tapping. */
export function CardChip() {
  return (
    <svg className="card-chip" viewBox="0 0 64 28" aria-hidden="true">
      <rect x="0.5" y="0.5" width="36" height="27" rx="6" fill="#d6ba78" />
      <path d="M0.5 9.5h11.5v9H0.5M36.5 9.5H25v9h11.5M12 9.5C12 5 13 3.5 14 0.5M25 9.5C25 5 24 3.5 23 0.5M12 18.5C12 23 13 24.5 14 27.5M25 18.5C25 23 24 24.5 23 27.5" fill="none" stroke="#7d6430" strokeWidth="1" strokeOpacity="0.7" />
      <path d="M46 9.5a9 9 0 0 1 0 9M50.5 7a14 14 0 0 1 0 14M55 4.5a19 19 0 0 1 0 19" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeOpacity="0.65" />
    </svg>
  );
}
