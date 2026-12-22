/** Calendar maths for the date picker, on YYYY-MM-DD keys. */

export interface CalendarMonth {
  year: number;
  /** 1–12 */
  month: number;
}

const pad = (value: number) => String(value).padStart(2, '0');

export function dayKey({ year, month }: CalendarMonth, day: number): string {
  return `${year}-${pad(month)}-${pad(day)}`;
}

export function monthOf(day: string): CalendarMonth {
  return { year: Number(day.slice(0, 4)), month: Number(day.slice(5, 7)) };
}

export function shiftMonth({ year, month }: CalendarMonth, by: number): CalendarMonth {
  const index = year * 12 + month - 1 + by;
  return { year: Math.floor(index / 12), month: (((index % 12) + 12) % 12) + 1 };
}

/** The month's days in week rows; null for the blanks before the 1st. `weekStart`: 0 Sunday … 6 Saturday. */
export function monthCells(shown: CalendarMonth, weekStart: number): (string | null)[] {
  const first = new Date(Date.UTC(shown.year, shown.month - 1, 1)).getUTCDay();
  const count = new Date(Date.UTC(shown.year, shown.month, 0)).getUTCDate();
  return [...Array.from({ length: (first - weekStart + 7) % 7 }, () => null), ...Array.from({ length: count }, (_, index) => dayKey(shown, index + 1))];
}

/** The first day of the week where this device's region is (Monday when the browser can't say). */
export function firstDayOfWeek(): number {
  try {
    const locale = new Intl.Locale(navigator.language) as Intl.Locale & { weekInfo?: { firstDay: number }; getWeekInfo?: () => { firstDay: number } };
    const info = locale.getWeekInfo?.() ?? locale.weekInfo;
    return info ? info.firstDay % 7 : 1;
  } catch {
    return 1;
  }
}

/** The week around `day`, first day to last. */
export function weekRange(day: string, weekStart: number): { from: string; to: string } {
  const date = new Date(`${day}T00:00:00Z`);
  const from = new Date(date.getTime() - ((date.getUTCDay() - weekStart + 7) % 7) * 86_400_000);
  const to = new Date(from.getTime() + 6 * 86_400_000);
  return { from: from.toISOString().slice(0, 10), to: to.toISOString().slice(0, 10) };
}
