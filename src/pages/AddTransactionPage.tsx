import { WalletCards } from 'lucide-react';
import { EmptyState } from '../components/EmptyState';
import { TransactionForm } from '../components/finance/TransactionForm';
import { SkeletonScreen } from '../components/ui/Skeleton';
import { useFinance } from '../store/financeStore';
import { showToast } from '../store/toastStore';
import type { PageProps } from './pageProps';

export function AddTransactionPage({ navigate }: PageProps) {
  const status = useFinance((s) => s.status);
  const hasAccounts = useFinance((s) => s.accounts.some((a) => a.archivedAt === null));
  if (status !== 'ready') return <SkeletonScreen variant="page" label="Loading…" />;
  if (!hasAccounts) {
    return (
      <section className="card">
        <EmptyState icon={<WalletCards size={28} aria-hidden="true" />} title="No accounts yet" message="Your Cash account is still being set up. Try again in a moment." />
      </section>
    );
  }
  return (
    <div className="page">
      <section className="card">
        <TransactionForm
          item={null}
          onCancel={() => navigate({ name: 'home' })}
          onEditCategories={() => navigate({ name: 'categories' })}
          onSaved={(message) => {
            showToast(message);
            navigate({ name: 'home' });
          }}
        />
      </section>
    </div>
  );
}
