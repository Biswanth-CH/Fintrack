import { ChevronRight, Repeat } from 'lucide-react';
import { todayKey } from '../../domain/ledger';
import { FREQUENCY_LABEL } from '../../domain/plans';
import { useCardMorph } from '../../hooks/useCardMorph';
import type { RecurringSchedule } from '../../types/finance';
import { formatMoney } from '../../utils/money';
import { formatDay } from './format';

export function scheduleStatusText(s: RecurringSchedule): string {
  if (s.status === 'paused') return 'Paused';
  if (s.status === 'ended' || !s.nextRunOn) return 'Ended';
  return `Next ${formatDay(s.nextRunOn, todayKey())}`;
}

/** A schedule: name, when next and which account; the amount and how often on the right. */
export function ScheduleRow({ schedule, accountName, onOpen }: { schedule: RecurringSchedule; accountName: string; onOpen: () => void }) {
  const tone = schedule.kind === 'income' ? 'income' : 'expense';
  const ref = useCardMorph<HTMLButtonElement>(`schedule:${schedule.id}`);
  return (
    <button type="button" ref={ref} className={`account-row${schedule.status !== 'active' ? ' is-muted' : ''}`} onClick={onOpen} data-testid="schedule-row">
      <span className={`tx-row__icon tx-row__icon--${tone}`}>
        <Repeat size={20} aria-hidden="true" />
      </span>
      <span className="account-row__text">
        <span className="account-row__name">{schedule.name}</span>
        <span className="account-row__meta">
          {scheduleStatusText(schedule)} · {accountName}
        </span>
      </span>
      <span className="tx-row__end">
        <span className={`account-row__balance amount--${tone}`}>
          {schedule.kind === 'income' ? '+' : '−'}
          {formatMoney(schedule.amountMinor, schedule.currency)}
        </span>
        <span className="account-row__meta">{FREQUENCY_LABEL[schedule.frequency].toLowerCase()}</span>
      </span>
      <ChevronRight size={18} aria-hidden="true" className="account-row__chevron" />
    </button>
  );
}
