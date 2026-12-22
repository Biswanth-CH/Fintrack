import { useState } from 'react';
import { Archive, Pencil, Scale, Trash2, WalletCards } from 'lucide-react';
import { EmptyState } from '../components/EmptyState';
import { AdjustBalanceModal, EditAccountModal, removalBlock, RemoveAccountDialog } from '../components/finance/AccountModals';
import { Facts } from '../components/finance/Facts';
import { ACCOUNT_KIND_LABEL, AccountIcon } from '../components/finance/icons';
import { CustomCards } from '../components/finance/CustomCards';
import { PageHeader } from '../components/finance/PageHeader';
import { TransactionRow } from '../components/finance/TransactionRow';
import { SkeletonHandoff } from '../components/ui/SkeletonHandoff';
import { SkeletonBlock, SkeletonRows } from '../components/ui/Skeleton';
import { AnimatedNumber } from '../components/ui/AnimatedNumber';
import { canRemoveAccount } from '../domain/ledger';
import { useCardMorph } from '../hooks/useCardMorph';
import { useRecentForAccount } from '../hooks/useRecentForAccount';
import { useFinance } from '../store/financeStore';
import { showToast } from '../store/toastStore';
import { useUiPreferences } from '../store/uiPreferencesStore';
import { formatMoney } from '../utils/money';
import type { PageProps } from './pageProps';

export function AccountDetailPage({ id, navigate, goBack }: PageProps & { id: string }) {
  const account = useFinance((s) => s.accounts.find((a) => a.id === id));
  const status = useFinance((s) => s.status);
  const counted = useUiPreferences((p) => !p.excludedAccountIds.includes(id));
  const { items, error } = useRecentForAccount(id);
  const [open, setOpen] = useState<'edit' | 'adjust' | 'remove' | null>(null);
  const [editing, setEditing] = useState(false);
  const heroRef = useCardMorph<HTMLElement>(`account:${id}`);

  if (!account) {
    return (
      <div className="page">
        <PageHeader title="Account" onBack={goBack} />
        {status === 'loading' ? <SkeletonBlock height={120} /> : <EmptyState icon={<WalletCards size={28} aria-hidden="true" />} title="Account not found" message="It may have been removed on another device." />}
      </div>
    );
  }

  const removal = canRemoveAccount(account);
  const blocked = removalBlock(account);
  const archived = account.archivedAt !== null;
  const close = () => setOpen(null);

  return (
    <div className="page">
      <PageHeader title={account.name} onBack={goBack} onRearrange={editing ? undefined : () => setEditing(true)} />
      <CustomCards
        screen="account"
        editing={editing}
        onDone={() => setEditing(false)}
        cards={[
          {
            id: 'summary',
            title: 'Balance',
            content: (
              <section ref={heroRef} className="card account-hero">
                <span className={`account-row__icon account-row__icon--${account.kind}`}>
                  <AccountIcon kind={account.kind} size={22} />
                </span>
                <span className="metric__label">Balance</span>
                <AnimatedNumber className={`account-hero__balance${account.balanceMinor < 0 ? ' amount--expense' : ''}`} value={formatMoney(account.balanceMinor, account.currency)} data-testid="account-balance" />
                <Facts
                  items={[
                    { label: 'Type', value: ACCOUNT_KIND_LABEL[account.kind] },
                    { label: 'Currency', value: account.currency },
                    account.isDefaultCash && { label: 'Default', value: 'Yes' },
                    archived ? { label: 'Status', value: 'Removed' } : { label: 'In total balance', value: counted ? 'Yes' : 'No' },
                  ]}
                />
                {!archived && (
                  <div className="action-row">
                    <button type="button" className="button button--ghost button--small" onClick={() => setOpen('edit')} data-testid="edit-account">
                      <Pencil size={16} aria-hidden="true" /> Edit
                    </button>
                    <button type="button" className="button button--ghost button--small" onClick={() => setOpen('adjust')} data-testid="adjust-balance">
                      <Scale size={16} aria-hidden="true" /> Adjust balance
                    </button>
                  </div>
                )}
              </section>
            ),
          },
          {
            id: 'activity',
            title: 'Recent activity',
            content: (
              <section className="card" aria-labelledby="activity-heading">
                <h2 id="activity-heading" className="card__title">
                  Recent activity
                </h2>
                {error && <p className="inline-alert">{error}</p>}
                <SkeletonHandoff loading={!items && !error} skeleton={<SkeletonRows rows={3} />}>
                  {items && items.length === 0 && <p className="card__text">No activity yet.</p>}
                  {items && items.length > 0 && (
                    <div className="list cascade">
                      {items.map((item) => (
                        <TransactionRow key={item.id} item={item} onOpen={() => navigate({ name: 'transaction', id: item.id })} />
                      ))}
                    </div>
                  )}
                </SkeletonHandoff>
              </section>
            ),
          },
        ]}
      />

      {!archived && (
        <section className="card settings-list">
          <button type="button" className="settings-row settings-row--danger" onClick={() => (blocked ? showToast(blocked, 'info') : setOpen('remove'))} aria-disabled={blocked !== null} data-testid="remove-account">
            {removal.allowed && removal.outcome === 'archive' ? <Archive size={18} aria-hidden="true" /> : <Trash2 size={18} aria-hidden="true" />}
            <span className="settings-row__label">
              Remove account
              {blocked && <span className="settings-row__hint">{blocked}</span>}
            </span>
          </button>
        </section>
      )}

      <EditAccountModal account={account} isOpen={open === 'edit'} onClose={close} />
      <AdjustBalanceModal account={account} isOpen={open === 'adjust'} onClose={close} />
      <RemoveAccountDialog account={account} isOpen={open === 'remove'} onClose={close} onRemoved={goBack} />
    </div>
  );
}
