/** The same mark as the app icon (public/logo-graph.svg). */
const MARK = `${import.meta.env.BASE_URL}logo-graph.svg`;

export function Brand() {
  return (
    <div className="brand auth-brand">
      <span className="brand__mark" aria-hidden="true">
        <img src={MARK} alt="" width={44} height={44} />
      </span>
      <h1 className="brand__name">
        Fin<span>Track</span>
      </h1>
    </div>
  );
}
