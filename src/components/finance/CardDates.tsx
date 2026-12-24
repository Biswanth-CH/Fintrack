import type { SearchFilters } from '../../domain/customQuery';
import type { DateKey } from '../../types/finance';
import { formatDateRange } from './format';
import { InfoLabel } from './InfoNote';

export interface Dates {
  from: DateKey | null;
  to: DateKey | null;
}

/** The dates a filter leaves in. Nothing for several stretches of time, which have no one start and end. */
export function datesOf({ date }: SearchFilters): Dates | undefined {
  if (!date || date.length === 0) return { from: null, to: null };
  return date.length === 1 ? date[0] : undefined;
}

/** A card's title, with a small button after it that tells which days its figures are of. */
export function DatedTitle({ title, dates }: { title: string; dates: Dates | undefined }) {
  return dates ? <InfoLabel text={title} label="Dates of this card" info={formatDateRange(dates.from, dates.to)} testId="card-dates" /> : <>{title}</>;
}
