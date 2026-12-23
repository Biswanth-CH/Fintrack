import { periodRange, previousRange, type PeriodChoice, type PeriodRange } from '../domain/analytics';
import { monthRange, todayKey } from '../domain/ledger';
import { addDays } from '../domain/plans';
import { ledgerSummary } from '../services/cloud/planService';
import type { DateKey, SummaryRow } from '../types/finance';
import { firstDayOfWeek } from '../utils/calendar';
import { getFinanceState } from './financeStore';
import { cachedQuery } from './history';

/** The reads behind Analytics, in one place so they can be fetched before the tab is opened. */
export interface ReportQuery {
  key: string;
  range: PeriodRange;
  load: () => Promise<SummaryRow[]>;
}

const query = (key: string, range: PeriodRange, bucket = range.bucket): ReportQuery => ({ key, range, load: () => ledgerSummary(range.from, range.to, bucket) });

export function periodQuery(choice: PeriodChoice, today: DateKey): ReportQuery {
  const range = periodRange(choice, today, firstDayOfWeek());
  return query(`${range.from}|${range.to}|${range.bucket}`, range);
}

export function previousQuery(range: PeriodRange): ReportQuery | null {
  const previous = previousRange(range);
  return previous && query(`${previous.from}|${previous.to}`, previous, 'month');
}

/** Twelve months with this one, by month. */
export function trendQuery(today: DateKey): ReportQuery {
  const month = monthRange(today);
  // Mid-month, eleven months back: safe whatever the lengths of the months between.
  const range: PeriodRange = { from: `${addDays(month.from, -320).slice(0, 7)}-01`, to: month.to, bucket: 'month' };
  return query(`trend|${range.from}`, range);
}

/** The last 30 days, by day: the expense chart's Month and Week, and what was spent today. */
export function recentQuery(today: DateKey): ReportQuery {
  return query(`recent|${today}`, { from: addDays(today, -29), to: today, bucket: 'day' });
}

/** Fetches what the Analytics tab shows first, once the app is idle. Failing is fine: the tab asks again. */
export async function warmAnalytics(): Promise<void> {
  if (getFinanceState().status !== 'ready') return;
  const today = todayKey();
  const current = periodQuery({ kind: 'month' }, today);
  await Promise.allSettled([current, previousQuery(current.range), trendQuery(today), recentQuery(today)].map((each) => each && cachedQuery(each.key, each.load)));
}
