import { useState } from 'react';
import { Plus, Target } from 'lucide-react';
import { EmptyState } from '../components/EmptyState';
import { GoalCard } from '../components/finance/GoalCard';
import { GoalModal } from '../components/finance/GoalModal';
import { PageHeader } from '../components/finance/PageHeader';
import { useFinance } from '../store/financeStore';
import type { PageProps } from './pageProps';

export function GoalsPage({ navigate, goBack }: PageProps) {
  const goals = useFinance((s) => s.goals);
  const [adding, setAdding] = useState(false);
  return (
    <div className="page">
      <PageHeader
        title="Savings goals"
        onBack={goBack}
        action={
          <button type="button" className="button button--primary button--small" onClick={() => setAdding(true)} data-testid="add-goal">
            <Plus size={18} aria-hidden="true" /> Add
          </button>
        }
      />
      {goals.length === 0 ? (
        <section className="card">
          <EmptyState icon={<Target size={28} aria-hidden="true" />} title="No goals yet" message="Set a target, a due date and track every contribution." />
        </section>
      ) : (
        <div className="goal-grid">
          {goals.map((goal) => (
            <GoalCard key={goal.id} goal={goal} onOpen={() => navigate({ name: 'goal', id: goal.id })} />
          ))}
        </div>
      )}
      <GoalModal isOpen={adding} goal={null} onClose={() => setAdding(false)} />
    </div>
  );
}
