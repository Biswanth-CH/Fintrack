/** The small star after the label of a field that must be filled in. */
export function Req() {
  return (
    <>
      <span className="req" aria-hidden="true">
        *
      </span>
      <span className="visually-hidden">, required</span>
    </>
  );
}
