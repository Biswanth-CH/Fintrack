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

export function formatTimestamp(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return formatDate(date, { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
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
