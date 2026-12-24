import { useState } from 'react';
import { ChevronDown, Pencil, ReceiptText, Settings2, Ungroup } from 'lucide-react';
import { EmptyNote } from '../EmptyNote';
import { monthRange, todayKey } from '../../domain/ledger';
import { type BudgetLine } from '../../domain/plans';
import { useCloudQuery } from '../../hooks/useCloudQuery';
import { listTransactions } from '../../services/cloud/transactionService';
import { DEFAULT_FILTERS, PAGE_SIZE } from '../../domain/transactionQuery';
import { BudgetBar } from './BudgetBar';
import { SkeletonRows } from '../ui/Skeleton';
import { TransactionRow } from './TransactionRow';

/** The latest ones, before "Show all". */
const FEW = 3;

interface BudgetCardProps {
  line: BudgetLine;
  open: boolean;
  onToggle: () => void;
  onEdit: () => void;
  onEditCategory: () => void;
  onOpenTransaction: (id: string) => void;
}

/** One budget as its bar, which says it all. Opens to its latest transactions and to changing it. */
export function BudgetCard({ line, open, onToggle, onEdit, onEditCategory, onOpenTransaction }: BudgetCardProps) {
  const [all, setAll] = useState(false);
  const month = monthRange(todayKey());
  const { category, members } = line;
  const ids = members?.map((member) => member.id) ?? [category.id];
  const { data, error, loading } = useCloudQuery(open ? `${ids.join(',')}|${month.from}` : null, async () => {
    const pages = await Promise.all(ids.map((categoryId) => listTransactions({ ...DEFAULT_FILTERS, type: 'expense', categoryId, from: month.from, to: month.to }, 0)));
    const items = pages.flatMap((page) => page.items).sort((a, b) => b.occurredOn.localeCompare(a.occurredOn) || b.createdAt.localeCompare(a.createdAt));
    return { items: items.slice(0, PAGE_SIZE) };
  });
  return (
    <article className={`budget-card budget-card--${line.status}${line.within ? ' budget-card--within' : ''}`} data-testid="budget-card">
      <button type="button" className="budget-card__head" onClick={onToggle} aria-expanded={open}>
        <BudgetBar
          line={line}
          end={<ChevronDown size={18} aria-hidden="true" className={`budget-card__chevron${open ? ' is-open' : ''}`} />}
        />
      </button>
      {open && (
        <div className="budget-card__body">
          {line.missingCurrencies.length > 0 && <p className="field__hint">{line.missingCurrencies.join(', ')} amounts not included (no exchange rate).</p>}
          {(members || line.within) && <p className="budget-card__group">{members ? members.map((member) => member.name).join(', ') : `Also in ${line.within?.name}`}</p>}
          <div className="budget-card__bar">
            <h3 className="budget-card__subtitle">This month</h3>
            {line.status === 'near' && <span className="budget-card__status">Nearly used</span>}
            <button type="button" className="icon-button" onClick={onEdit} aria-label={`${members ? 'Edit group' : 'Edit budget'} ${category.name}`} data-testid="edit-budget">
              <Pencil size={18} aria-hidden="true" />
            </button>
            <button type="button" className="icon-button" onClick={onEditCategory} aria-label={`${members ? 'Ungroup' : 'Edit category'} ${category.name}`} data-testid="edit-category">
              {members ? <Ungroup size={18} aria-hidden="true" /> : <Settings2 size={18} aria-hidden="true" />}
            </button>
          </div>
          {loading && <SkeletonRows rows={2} />}
          {error && <p className="inline-alert">{error}</p>}
          {data && data.items.length === 0 && <EmptyNote icon={ReceiptText} text="No spending here yet" />}
          {data && data.items.length > 0 && (
            <div className="list">
              {data.items.slice(0, all ? undefined : FEW).map((item) => (
                <TransactionRow key={item.id} item={item} onOpen={() => onOpenTransaction(item.id)} />
              ))}
            </div>
          )}
          {data && data.items.length > FEW && (
            <button type="button" className="link-button card__more" onClick={() => setAll((v) => !v)} aria-expanded={all} data-testid="budget-all">
              {all ? 'Show fewer' : `Show all ${data.items.length}`} <ChevronDown size={16} aria-hidden="true" className={`chevron${all ? ' is-open' : ''}`} />
            </button>
          )}
        </div>
      )}
    </article>
  );
}
