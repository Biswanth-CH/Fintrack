import { useEffect, useRef } from 'react';

/** Calls `clear` with the name of each value that was changed, so the error of a field goes once the field is edited. */
export function useClearOnChange(values: Readonly<Record<string, unknown>>, clear: (name: string) => void): void {
  const before = useRef(values);
  useEffect(() => {
    const last = before.current;
    before.current = values;
    for (const name of Object.keys(values)) if (values[name] !== last[name]) clear(name);
  });
}
