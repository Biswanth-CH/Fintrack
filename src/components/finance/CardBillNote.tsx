import { todayKey } from '../../domain/ledger';
import type { useCardBills } from '../../hooks/useCardBills';
import { formatDay } from './format';

/** Under "To pay this month": when the next bill is due, and which cards the amount leaves out. */
export function CardBillNote({ bills }: { bills: ReturnType<typeof useCardBills> }) {
  const today = todayKey();
  const { next, unknown } = bills;
  const needDays = unknown.filter((card) => card.needsDays).map((card) => card.name);
  const failed = unknown.filter((card) => !card.needsDays).map((card) => card.name);
  return (
    <>
      {next && (
        <span className={`summary__meta${next.dueOn < today ? ' amount--expense' : ''}`}>
          {next.dueOn < today ? 'Was due:' : 'Next due:'} {formatDay(next.dueOn, today)}
        </span>
      )}
      {bills.open && <span className="metric__note">Includes purchases on a statement that is still open.</span>}
      {needDays.length > 0 && (
        <span className="metric__note" data-testid="bills-unknown">
          {needDays.join(', ')} not included: add the statement day and due day to the card.
        </span>
      )}
      {failed.length > 0 && <span className="metric__note">Couldn’t work out the bill for {failed.join(', ')} right now.</span>}
    </>
  );
}
