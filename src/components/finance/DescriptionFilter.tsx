import { useMemo } from 'react';
import type { ReportRow } from '../../domain/customChart';
import { useCloudQuery } from '../../hooks/useCloudQuery';
import { reportTransactions } from '../../store/financeStore';
import { MultiSelect } from '../ui/Select';

/** Every description used so far, most used first, to tick any of. Upper and lower case count as one. */
export function DescriptionFilter({ values, onChange, invalid }: { values: string[]; onChange: (values: string[]) => void; invalid: boolean }) {
  const { data, error } = useCloudQuery('descriptions', () => reportTransactions({}, 'description'));
  const options = useMemo(() => {
    const known = new Map<string, { label: string; count: number }>();
    for (const { key, label, count } of (data ?? []) as ReportRow[]) if (key) known.set(key, { label: known.get(key)?.label ?? label ?? key, count: count + (known.get(key)?.count ?? 0) });
    // One that is no longer used stays ticked until it is cleared.
    for (const value of values) if (!known.has(value)) known.set(value, { label: value, count: 0 });
    return [...known].sort(([, a], [, b]) => b.count - a.count || a.label.localeCompare(b.label)).map(([value, { label, count }]) => ({ value, label, hint: String(count) }));
  }, [data, values]);
  return (
    <div>
      <MultiSelect ariaLabel="Description" values={values} options={options} onChange={onChange} disabled={!data} placeholder={data || error ? 'Choose' : 'Loading…'} invalid={invalid} testId="custom-description" />
      {error && !data && <span className="field__error">{error}</span>}
    </div>
  );
}
