import { weekRange } from '../../utils/calendar';
import type { DateKey } from '../../types/finance';
import { formatDate } from '../../utils/intl';

/** "20 Dec 2026"; "Today" / "Yesterday" for recent days (device time zone). */
export function formatDay(day: DateKey, today: DateKey): string {
  if (day === today) return 'Today';
  const date = new Date(`${day}T00:00:00`);
  const yesterday = new Date(`${today}T00:00:00`);
  yesterday.setDate(yesterday.getDate() - 1);
  if (date.getTime() === yesterday.getTime()) return 'Yesterday';
  return formatDate(date, { day: 'numeric', month: 'short', year: date.getFullYear() === yesterday.getFullYear() ? undefined : 'numeric' });
}

export type PeriodUnit = 'day' | 'week' | 'month' | 'year';

/** The week, month or year around `day`, e.g. "This week", "14 Dec to 20 Dec", "December 2026", "2026". */
export function formatPeriod(unit: PeriodUnit, day: DateKey, today: DateKey, weekStart: number): string {
  if (unit === 'day') return formatDay(day, today);
  if (unit === 'year') return day.slice(0, 4);
  if (unit === 'month') return formatDate(new Date(`${day}T00:00:00`), { month: 'long', year: 'numeric' });
  const { from, to } = weekRange(day, weekStart);
  if (from <= today && today <= to) return 'This week';
  const short = (key: DateKey, year: boolean) => formatDate(new Date(`${key}T00:00:00`), { day: 'numeric', month: 'short', year: year ? 'numeric' : undefined });
  return `${short(from, false)} to ${short(to, to.slice(0, 4) !== today.slice(0, 4))}`;
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** "Dec 31st of 2026". */
function formatOrdinalDay(key: DateKey): string {
  const day = Number(key.slice(8, 10));
  const ending = day > 10 && day < 14 ? 'th' : (['th', 'st', 'nd', 'rd'][day % 10] ?? 'th');
  return `${MONTHS[Number(key.slice(5, 7)) - 1]} ${day}${ending} of ${key.slice(0, 4)}`;
}

/** "Dec 1st of 2026 - Dec 31st of 2026". One date for a single day. */
export function formatDateRange(from: DateKey | null, to: DateKey | null): string {
  if (from && to) return from === to ? formatOrdinalDay(from) : `${formatOrdinalDay(from)} - ${formatOrdinalDay(to)}`;
  if (from) return `From ${formatOrdinalDay(from)}`;
  return to ? `Up to ${formatOrdinalDay(to)}` : 'All time';
}

export function formatTimestamp(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return formatDate(date, { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
}

/** "5 min ago" within the hour, else the time. For lists that already say the day. */
export function formatClock(iso: string, now: Date = new Date()): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return now.getTime() - date.getTime() < 3_600_000 ? formatRelative(iso, now) : formatDate(date, { hour: 'numeric', minute: '2-digit' });
}

/** "5 min ago", "3 h ago", else the date. */
export function formatRelative(iso: string, now: Date = new Date()): string {
  const date = new Date(iso);
  const seconds = Math.round((now.getTime() - date.getTime()) / 1000);
  if (Number.isNaN(seconds)) return '';
  if (seconds < 60) return 'Just now';
  if (seconds < 3600) return `${Math.floor(seconds / 60)} min ago`;
  if (seconds < 86_400) return `${Math.floor(seconds / 3600)} h ago`;
  return formatTimestamp(iso);
}
