import { todayKey } from '../../domain/ledger';
import type { useCardBills } from '../../hooks/useCardBills';
import { formatDay } from './format';

/** Under "To pay this month": when the next bill is due, and which cards the amount leaves out. */
export function CardBillNote({ bills }: { bills: ReturnType<typeof useCardBills> }) {
  const { unknown } = bills;
  const needDays = unknown.filter((card) => card.needsDays).map((card) => card.name);
  const failed = unknown.filter((card) => !card.needsDays).map((card) => card.name);
  return (
    <>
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

/** When the next card bill is due; red once that day has passed. */
export function DueText({ bill }: { bill: { dueOn: string } }) {
  const today = todayKey();
  const late = bill.dueOn < today;
  return (
    <span className={late ? 'amount--expense' : undefined}>
      {late ? 'Was due' : 'Next due'} {formatDay(bill.dueOn, today)}
    </span>
  );
}
