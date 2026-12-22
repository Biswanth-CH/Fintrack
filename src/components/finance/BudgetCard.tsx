import { useState } from 'react';
import { ChevronDown, Pencil, Settings2 } from 'lucide-react';
import { monthRange, todayKey } from '../../domain/ledger';
import { formatPercent, type BudgetLine } from '../../domain/plans';
import { useCloudQuery } from '../../hooks/useCloudQuery';
import { listTransactions } from '../../services/cloud/transactionService';
import { DEFAULT_FILTERS } from '../../domain/transactionQuery';
import { formatMoney } from '../../utils/money';
import { Facts } from './Facts';
import { CategoryIcon } from './icons';
import { SkeletonRows } from '../ui/Skeleton';
import { ProgressBar } from './ProgressBar';
import { TransactionRow } from './TransactionRow';
import { describeRule } from './BudgetModal';

const STATUS_LABEL = { none: 'No budget', ok: 'On track', near: 'Nearly used', over: 'Exceeded' } as const;

interface BudgetCardProps {
  line: BudgetLine;
  monthIncomeMinor: number;
  onEdit: () => void;
  onEditCategory: () => void;
  onOpenTransaction: (id: string) => void;
}

/** One category's month: allocated, spent, remaining and progress; expands to its transactions. */
export function BudgetCard({ line, monthIncomeMinor, onEdit, onEditCategory, onOpenTransaction }: BudgetCardProps) {
  const [open, setOpen] = useState(false);
  const month = monthRange(todayKey());
  const { data, error, loading } = useCloudQuery(open ? `${line.category.id}|${month.from}` : null, () =>
    listTransactions({ ...DEFAULT_FILTERS, type: 'expense', categoryId: line.category.id, from: month.from, to: month.to }, 0),
  );
  const { category, currency } = line;
  return (
    <article className={`budget-card budget-card--${line.status}`} data-testid="budget-card">
      <button type="button" className="budget-card__head" onClick={() => setOpen((v) => !v)} aria-expanded={open}>
        <span className="tx-row__icon tx-row__icon--neutral">
          <CategoryIcon name={category.icon} />
        </span>
        <span className="budget-card__text">
          <span className="budget-card__name">{category.name}</span>
          <span className="budget-card__spent">{formatMoney(line.spentMinor, currency)}</span>
          <span className="budget-card__meta">{line.limitMinor === null ? 'spent, no limit' : `of ${formatMoney(line.limitMinor, currency)}`}</span>
        </span>
        <span className="budget-card__percent">{line.limitMinor === null ? '' : formatPercent(line.usedBasisPoints)}</span>
        <ChevronDown size={18} aria-hidden="true" className={`budget-card__chevron${open ? ' is-open' : ''}`} />
      </button>
      {line.limitMinor !== null && <ProgressBar basisPoints={line.usedBasisPoints} tone={line.status} label={`${category.name}: ${formatPercent(line.usedBasisPoints)} used`} />}
      {open && (
        <div className="budget-card__body">
          <Facts
            items={[
              { label: 'Monthly limit', value: line.budget ? describeRule(line.budget.rule, currency, monthIncomeMinor) : 'No budget' },
              { label: 'Spent this month', value: formatMoney(line.spentMinor, currency) },
              line.remainingMinor !== null && { label: line.remainingMinor < 0 ? 'Over by' : 'Remaining', value: formatMoney(Math.abs(line.remainingMinor), currency), tone: line.remainingMinor < 0 ? 'expense' : undefined },
              { label: 'Status', value: STATUS_LABEL[line.status] },
            ]}
          />
          {line.missingCurrencies.length > 0 && <p className="field__hint">{line.missingCurrencies.join(', ')} amounts not included (no exchange rate).</p>}
          <div className="action-row">
            <button type="button" className="button button--ghost button--small" onClick={onEdit} data-testid="edit-budget">
              <Pencil size={16} aria-hidden="true" /> {line.budget ? 'Edit budget' : 'Set budget'}
            </button>
            <button type="button" className="button button--ghost button--small" onClick={onEditCategory} data-testid="edit-category">
              <Settings2 size={16} aria-hidden="true" /> Edit category
            </button>
          </div>
          <h3 className="budget-card__subtitle">This month</h3>
          {loading && <SkeletonRows rows={2} />}
          {error && <p className="inline-alert">{error}</p>}
          {data && data.items.length === 0 && <p className="card__text">No spending in this category yet.</p>}
          {data && data.items.length > 0 && (
            <div className="list">
              {data.items.map((item) => (
                <TransactionRow key={item.id} item={item} onOpen={() => onOpenTransaction(item.id)} />
              ))}
            </div>
          )}
        </div>
      )}
    </article>
  );
}
