import { useState } from 'react';
import { ListChecks, Pencil, Trash2, X } from 'lucide-react';
import { todayKey } from '../../domain/ledger';
import type { PageProps } from '../../pages/pageProps';
import type { TransactionListItem } from '../../types/finance';
import { SwipeRow } from '../motion/SwipeRow';
import { SwipeHint } from '../SwipeHint';
import { DeleteTransactionDialog, DeleteTransactionsDialog } from './DeleteTransactionsDialog';
import { formatDay } from './format';
import { TransactionRow } from './TransactionRow';

const canEdit = (item: TransactionListItem): boolean => item.kind === 'income' || item.kind === 'expense' || item.kind === 'transfer';

export interface Selection {
  on: boolean;
  chosen: TransactionListItem[];
  has: (id: string) => boolean;
  toggle: (id: string) => void;
  toggleAll: () => void;
  start: () => void;
  stop: () => void;
}

/** Picking several rows of a list. Only rows on the screen count, so nothing out of sight is ever deleted. */
export function useSelection(shown: readonly TransactionListItem[]): Selection {
  const [ids, setIds] = useState<ReadonlySet<string> | null>(null);
  const chosen = ids ? shown.filter((item) => ids.has(item.id)) : [];
  return {
    on: ids !== null,
    chosen,
    has: (id) => ids?.has(id) === true,
    toggle: (id) => setIds((current) => new Set(current?.has(id) ? [...current].filter((each) => each !== id) : [...(current ?? []), id])),
    toggleAll: () => setIds(new Set(chosen.length === shown.length ? [] : shown.map((item) => item.id))),
    start: () => setIds(new Set()),
    stop: () => setIds(null),
  };
}

export function SelectButton({ selection, disabled }: { selection: Selection; disabled: boolean }) {
  return (
    <button type="button" className={`icon-button${selection.on ? ' is-active' : ''}`} onClick={selection.on ? selection.stop : selection.start} disabled={disabled && !selection.on} aria-pressed={selection.on} aria-label="Select transactions" data-testid="tx-select">
      {selection.on ? <X size={18} aria-hidden="true" /> : <ListChecks size={18} aria-hidden="true" />}
    </button>
  );
}

/** The lines of the bill: swipe for one, or pick several. */
export function TransactionList({ items, byDay, loading, selection, navigate }: { items: readonly TransactionListItem[]; byDay: boolean; loading: boolean; selection: Selection; navigate: PageProps['navigate'] }) {
  const [deleting, setDeleting] = useState<TransactionListItem | null>(null);
  const today = todayKey();
  return (
    <div className="hinted">
      {!selection.on && <SwipeHint on="transaction" />}
      <section className="list--swipe bill-list cascade" aria-busy={loading} data-testid="tx-list">
        {items.map((item, index) => {
          const previous = items[index - 1];
          const header = byDay && (!previous || previous.occurredOn !== item.occurredOn);
          return (
            <div key={item.id} className="list__group">
              {header && <h3 className="list__day">{formatDay(item.occurredOn, today)}</h3>}
              <SwipeRow
                testId="tx-swipe"
                disabled={selection.on}
                actions={[
                  ...(canEdit(item) ? [{ label: 'Edit', icon: Pencil, tone: 'brand' as const, onPress: () => navigate({ name: 'transaction-edit', id: item.id }) }] : []),
                  { label: 'Delete', icon: Trash2, tone: 'danger' as const, onPress: () => setDeleting(item) },
                ]}
              >
                <TransactionRow
                  item={item}
                  showDate={!byDay}
                  selected={selection.on ? selection.has(item.id) : undefined}
                  onOpen={() => (selection.on ? selection.toggle(item.id) : navigate({ name: 'transaction', id: item.id }))}
                />
              </SwipeRow>
            </div>
          );
        })}
      </section>
      <DeleteTransactionDialog item={deleting} onClose={() => setDeleting(null)} />
    </div>
  );
}

/** Stays above the tab bar while rows are picked. */
export function SelectionBar({ selection, total }: { selection: Selection; /** How many can be picked. */ total: number }) {
  const [asking, setAsking] = useState(false);
  const count = selection.chosen.length;
  return (
    <>
      {selection.on && (
        <div className="bill-footer" role="group" aria-label="Selected transactions">
          <button type="button" className="icon-button" onClick={selection.stop} aria-label="Stop selecting" data-testid="select-stop">
            <X size={20} aria-hidden="true" />
          </button>
          <button type="button" className="button button--ghost" onClick={selection.toggleAll} disabled={total === 0} data-testid="select-all">
            {count > 0 && count === total ? 'None' : 'All'}
          </button>
          <button type="button" className="button button--danger" onClick={() => setAsking(true)} disabled={count === 0} data-testid="delete-selected">
            <Trash2 size={18} aria-hidden="true" /> Delete{count > 0 ? ` ${count}` : ''}
          </button>
        </div>
      )}
      <DeleteTransactionsDialog
        items={selection.chosen}
        isOpen={asking}
        onClose={() => setAsking(false)}
        onDeleted={() => {
          setAsking(false);
          selection.stop();
        }}
      />
    </>
  );
}
