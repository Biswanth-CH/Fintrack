import { useState } from 'react';
import { PiggyBank } from 'lucide-react';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { EmptyState } from '../components/EmptyState';
import { BudgetCard } from '../components/finance/BudgetCard';
import { BudgetModal } from '../components/finance/BudgetModal';
import { BudgetOverviewCard } from '../components/finance/BudgetOverviewCard';
import { PageHeader } from '../components/finance/PageHeader';
import type { BudgetLine } from '../domain/plans';
import { useBudgets } from '../hooks/useBudgets';
import { errorMessage } from '../services/cloud/cloudErrors';
import { archiveCategory } from '../store/financeStore';
import { showToast } from '../store/toastStore';
import type { Category } from '../types/finance';
import type { PageProps } from './pageProps';

/** All expense categories with this month's budget, spending and progress. */
export function BudgetsPage({ navigate, goBack }: PageProps) {
  const { lines, overview, base, incomeIn } = useBudgets();
  const [editing, setEditing] = useState<BudgetLine | null>(null);
  const [deleting, setDeleting] = useState<Category | null>(null);
  const monthName = new Date().toLocaleDateString(undefined, { month: 'long', year: 'numeric' });

  const confirmDelete = async () => {
    const category = deleting;
    setDeleting(null);
    if (!category) return;
    try {
      await archiveCategory(category.id);
      showToast(`${category.name} deleted. Past transactions keep it.`);
    } catch (cause) {
      showToast(errorMessage(cause), 'error');
    }
  };

  return (
    <div className="page">
      <PageHeader title="Budgets" onBack={goBack} />
      <p className="page-subtitle">{monthName} · budgets cover all your accounts</p>
      <section className="card">
        <BudgetOverviewCard overview={overview} />
      </section>
      {lines.length === 0 ? (
        <section className="card">
          <EmptyState icon={<PiggyBank size={28} aria-hidden="true" />} title="No expense categories" message="Add an expense with a category to start budgeting." />
        </section>
      ) : (
        <section className="card list" aria-label="Category budgets">
          {lines.map((line) => (
            <BudgetCard
              key={line.category.id}
              line={line}
              monthIncomeMinor={incomeIn(line.currency)}
              onEdit={() => setEditing(line)}
              onDeleteCategory={line.category.isDefault ? undefined : () => setDeleting(line.category)}
              onOpenTransaction={(id) => navigate({ name: 'transaction', id })}
            />
          ))}
        </section>
      )}
      {editing && (
        <BudgetModal isOpen category={editing.category} budget={editing.budget} currency={base} monthIncomeMinor={incomeIn(editing.budget?.currency ?? base)} onClose={() => setEditing(null)} />
      )}
      <ConfirmDialog
        isOpen={deleting !== null}
        title={`Delete ${deleting?.name ?? 'category'}?`}
        description="It disappears from forms and budgets. Past transactions keep the category name; nothing is deleted from your history."
        confirmLabel="Delete category"
        destructive
        onCancel={() => setDeleting(null)}
        onConfirm={() => void confirmDelete()}
      />
    </div>
  );
}
