/** The bar's exact shape before sign-in is confirmed, so nothing moves when the real one takes over. */
export function BottomNavPlaceholder() {
  return (
    <div className="bottom-nav" aria-hidden="true">
      <div className="bottom-nav__inner" />
    </div>
  );
}
