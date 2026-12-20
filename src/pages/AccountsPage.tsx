import { useState } from 'react';
import { Plus } from 'lucide-react';
import { AccountRow } from '../components/finance/AccountRow';
import { BalanceSummary } from '../components/finance/BalanceSummary';
import { PageHeader } from '../components/finance/PageHeader';
import { SkeletonScreen } from '../components/ui/Skeleton';
import { useFinance } from '../store/financeStore';
import type { PageProps } from './pageProps';

/** Manage Accounts: every account with currency, type and balance; removed ones on request. */
export function AccountsPage({ navigate, goBack }: PageProps) {
  const accounts = useFinance((s) => s.accounts);
  const status = useFinance((s) => s.status);
  const baseCurrency = useFinance((s) => s.profile?.baseCurrency ?? 'INR');
  const rates = useFinance((s) => s.rates);
  const [showRemoved, setShowRemoved] = useState(false);
  const active = accounts.filter((a) => a.archivedAt === null && a.kind !== 'credit_card');
  const cards = accounts.filter((a) => a.archivedAt === null && a.kind === 'credit_card');
  const removed = accounts.filter((a) => a.archivedAt !== null);

  return (
    <div className="page">
      <PageHeader
        title="Accounts"
        onBack={goBack}
        action={
          <button type="button" className="button button--primary button--small" onClick={() => navigate({ name: 'account-new' })} data-testid="add-account">
            <Plus size={18} aria-hidden="true" /> Add
          </button>
        }
      />
      {status === 'loading' ? (
        <SkeletonScreen variant="list" label="Loading accounts…" />
      ) : (
        <>
          <section className="card">
            <BalanceSummary accounts={accounts} baseCurrency={baseCurrency} rates={rates} />
          </section>
          <section className="card list" aria-label="Accounts">
            {active.map((account) => (
              <AccountRow key={account.id} account={account} onOpen={() => navigate({ name: 'account', id: account.id })} />
            ))}
          </section>
          <section className="card list" aria-label="Credit cards">
            <div className="card__header">
              <h2 className="card__title">Credit cards</h2>
              <button type="button" className="link-button" onClick={() => navigate({ name: 'cards' })}>
                Card dashboard
              </button>
            </div>
            {cards.length === 0 && <p className="card__text">No credit cards. Cards are kept apart from your balance.</p>}
            {cards.map((account) => (
              <AccountRow key={account.id} account={account} onOpen={() => navigate({ name: 'card', id: account.id })} />
            ))}
          </section>
          {removed.length > 0 && (
            <>
              <button type="button" className="link-button" onClick={() => setShowRemoved((v) => !v)} aria-expanded={showRemoved}>
                {showRemoved ? 'Hide' : 'Show'} removed accounts ({removed.length})
              </button>
              {showRemoved && (
                <section className="card list list--muted" aria-label="Removed accounts">
                  {removed.map((account) => (
                    <AccountRow key={account.id} account={account} onOpen={() => navigate(account.kind === 'credit_card' ? { name: 'card', id: account.id } : { name: 'account', id: account.id })} />
                  ))}
                </section>
              )}
            </>
          )}
        </>
      )}
    </div>
  );
}
