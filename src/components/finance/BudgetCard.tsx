import { useState } from 'react';
import { ChevronDown, Pencil, Trash2 } from 'lucide-react';
import { monthRange, todayKey } from '../../domain/ledger';
import { formatPercent, type BudgetLine } from '../../domain/plans';
import { useCloudQuery } from '../../hooks/useCloudQuery';
import { listTransactions } from '../../services/cloud/transactionService';
import { DEFAULT_FILTERS } from '../../domain/transactionQuery';
import { formatMoney } from '../../utils/money';
import { CategoryIcon } from './icons';
import { ProgressBar } from './ProgressBar';
import { TransactionRow } from './TransactionRow';
import { describeRule } from './BudgetModal';

const STATUS_LABEL = { none: 'No budget', ok: 'On track', near: 'Nearly used', over: 'Exceeded' } as const;

interface BudgetCardProps {
  line: BudgetLine;
  monthIncomeMinor: number;
  onEdit: () => void;
  onDeleteCategory?: () => void;
  onOpenTransaction: (id: string) => void;
}

/** One category's month: allocated, spent, remaining and progress; expands to its transactions. */
export function BudgetCard({ line, monthIncomeMinor, onEdit, onDeleteCategory, onOpenTransaction }: BudgetCardProps) {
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
          <span className="budget-card__meta">
            {line.limitMinor === null ? `${formatMoney(line.spentMinor, currency)} spent · no budget` : `${formatMoney(line.spentMinor, currency)} of ${formatMoney(line.limitMinor, currency)}`}
          </span>
        </span>
        <span className="budget-card__percent">{line.limitMinor === null ? '' : formatPercent(line.usedBasisPoints)}</span>
        <ChevronDown size={18} aria-hidden="true" className={`budget-card__chevron${open ? ' is-open' : ''}`} />
      </button>
      {line.limitMinor !== null && <ProgressBar basisPoints={line.usedBasisPoints} tone={line.status} label={`${category.name}: ${formatPercent(line.usedBasisPoints)} used`} />}
      {open && (
        <div className="budget-card__body">
          <dl className="tx-detail__list">
            <div className="tx-detail__row">
              <dt>Allocated</dt>
              <dd>{line.budget ? describeRule(line.budget.rule, currency, monthIncomeMinor) : 'No budget'}</dd>
            </div>
            <div className="tx-detail__row">
              <dt>Spent this month</dt>
              <dd>{formatMoney(line.spentMinor, currency)}</dd>
            </div>
            {line.remainingMinor !== null && (
              <div className="tx-detail__row">
                <dt>{line.remainingMinor < 0 ? 'Over by' : 'Remaining'}</dt>
                <dd className={line.remainingMinor < 0 ? 'amount--expense' : ''}>{formatMoney(Math.abs(line.remainingMinor), currency)}</dd>
              </div>
            )}
            {line.limitMinor !== null && (
              <div className="tx-detail__row">
                <dt>Maximum spending limit</dt>
                <dd>{formatMoney(line.limitMinor, currency)}</dd>
              </div>
            )}
            <div className="tx-detail__row">
              <dt>Status</dt>
              <dd>
                {STATUS_LABEL[line.status]}
                {line.limitMinor !== null && ` · ${formatPercent(line.usedBasisPoints)} used`}
              </dd>
            </div>
          </dl>
          {line.missingCurrencies.length > 0 && <p className="field__hint">{line.missingCurrencies.join(', ')} amounts not included (no exchange rate).</p>}
          <div className="action-row">
            <button type="button" className="button button--ghost button--small" onClick={onEdit} data-testid="edit-budget">
              <Pencil size={16} aria-hidden="true" /> {line.budget ? 'Edit budget' : 'Set budget'}
            </button>
            {onDeleteCategory && (
              <button type="button" className="button button--ghost button--small" onClick={onDeleteCategory} data-testid="delete-category">
                <Trash2 size={16} aria-hidden="true" /> Delete category
              </button>
            )}
          </div>
          <h3 className="budget-card__subtitle">This month</h3>
          {loading && <p className="card__text">Loading…</p>}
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
