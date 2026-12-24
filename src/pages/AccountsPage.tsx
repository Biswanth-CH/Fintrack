import { useState } from 'react';
import { CreditCard, Pencil, Plus, Scale, Trash2 } from 'lucide-react';
import { EmptyAction, EmptyNote } from '../components/EmptyNote';
import { AdjustBalanceModal, EditAccountModal, removalBlock, RemoveAccountDialog } from '../components/finance/AccountModals';
import { AccountRow } from '../components/finance/AccountRow';
import { BalanceSummary } from '../components/finance/BalanceSummary';
import { CardArt } from '../components/finance/CardArt';
import { Switch } from '../components/ui/Switch';
import { CustomCards } from '../components/finance/CustomCards';
import { PageHeader } from '../components/finance/PageHeader';
import { SwipeHint } from '../components/SwipeHint';
import { SwipeRow } from '../components/motion/SwipeRow';
import { SkeletonScreen } from '../components/ui/Skeleton';
import { SkeletonHandoff } from '../components/ui/SkeletonHandoff';
import type { AccountWithBalance } from '../domain/ledger';
import { toggleId } from '../domain/uiPreferences';
import { useCardMorph } from '../hooks/useCardMorph';
import { useFinance } from '../store/financeStore';
import { showToast } from '../store/toastStore';
import { updateUiPreferences, useUiPreferences } from '../store/uiPreferencesStore';
import type { AccountKind } from '../types/finance';
import type { PageProps } from './pageProps';

const GROUPS: { kind: AccountKind; title: string }[] = [
  { kind: 'bank', title: 'Bank accounts' },
  { kind: 'wallet', title: 'UPI & wallets' },
  { kind: 'cash', title: 'Cash' },
];

/** Manage accounts: each balance, which accounts count in the total, add, edit, adjust, remove. */
export function AccountsPage({ navigate, goBack }: PageProps) {
  const accounts = useFinance((s) => s.accounts);
  const status = useFinance((s) => s.status);
  const baseCurrency = useFinance((s) => s.profile?.baseCurrency ?? 'INR');
  const rates = useFinance((s) => s.rates);
  const excluded = useUiPreferences((p) => p.excludedAccountIds);
  const [showRemoved, setShowRemoved] = useState(false);
  const [target, setTarget] = useState<{ id: string; action: 'edit' | 'adjust' | 'remove' | null } | null>(null);
  const summaryRef = useCardMorph<HTMLElement>('section:accounts');
  const [editing, setEditing] = useState(false);
  const active = accounts.filter((a) => a.archivedAt === null && a.kind !== 'credit_card');
  const cards = accounts.filter((a) => a.archivedAt === null && a.kind === 'credit_card');
  const removed = accounts.filter((a) => a.archivedAt !== null);
  const chosen = accounts.find((a) => a.id === target?.id);
  const close = () => setTarget((t) => t && { ...t, action: null });

  const askRemove = (account: AccountWithBalance) => {
    const reason = removalBlock(account);
    if (reason) showToast(reason, 'info');
    else setTarget({ id: account.id, action: 'remove' });
  };
  const setCounted = (id: string, counted: boolean) => updateUiPreferences((p) => ({ excludedAccountIds: toggleId(p.excludedAccountIds, id, !counted) }));

  return (
    <div className="page">
      <PageHeader
        title="Accounts"
        onBack={goBack}
        onRearrange={editing || status === 'loading' ? undefined : () => setEditing(true)}
        action={
          <button type="button" className="button button--primary button--small" onClick={() => navigate({ name: 'account-new' })} data-testid="add-account">
            <Plus size={18} aria-hidden="true" /> Add
          </button>
        }
      />
      <SkeletonHandoff loading={status === 'loading'} skeleton={<SkeletonScreen variant="list" label="Loading accounts…" />}>
        <div className="page">
          {!editing && active.length > 0 && <SwipeHint on="account" />}
          <CustomCards
            screen="accounts"
            editing={editing}
            onDone={() => setEditing(false)}
            cards={[
              {
                id: 'total',
                title: 'Total balance',
                content: (
                  <section ref={summaryRef} className="card card--wallet">
                    <CardArt kind="wallet" />
                    <BalanceSummary accounts={accounts} baseCurrency={baseCurrency} rates={rates} />
                  </section>
                ),
              },
              ...GROUPS.flatMap(({ kind, title }) => {
                const list = active.filter((a) => a.kind === kind);
                if (list.length === 0) return [];
                return [{
                  id: kind, title, content: (
                    <section key={kind} aria-label={title} className="group">
                      <h2 className="group__title">{title}</h2>
                      <div className="card list--swipe cascade">
                        {list.map((account) => (
                          <SwipeRow
                            key={account.id}
                            testId="account-swipe"
                            actions={[
                              { label: 'Edit', icon: Pencil, tone: 'brand', onPress: () => setTarget({ id: account.id, action: 'edit' }) },
                              { label: 'Adjust', icon: Scale, onPress: () => setTarget({ id: account.id, action: 'adjust' }) },
                              { label: 'Remove', icon: Trash2, tone: 'danger', onPress: () => askRemove(account) },
                            ]}
                          >
                            <div className="account-manage">
                              <AccountRow account={account} onOpen={() => navigate({ name: 'account', id: account.id })} />
                              <label className="switch-row">
                                <span>Count in total balance</span>
                                <Switch checked={!excluded.includes(account.id)} onChange={(on) => setCounted(account.id, on)} label={`Count ${account.name} in total balance`} testId="count-account" />
                              </label>
                            </div>
                          </SwipeRow>
                        ))}
                      </div>
                    </section>
                  )
                }];
              }),
              {
                id: 'cards',
                title: 'Credit cards',
                content: (
                  <section aria-label="Credit cards" className="group">
                    <div className="card__header">
                      <h2 className="group__title">Credit cards</h2>
                      <button type="button" className="link-button" onClick={() => navigate({ name: 'cards' })} aria-label="Open credit cards">
                        Open
                      </button>
                    </div>
                    {cards.length === 0 ? (
                      <div className="card">
                        <EmptyNote row icon={CreditCard} text="No credit cards yet" action={<EmptyAction label="Add" name="Add a credit card" onPress={() => navigate({ name: 'card-new' })} />} />
                      </div>
                    ) : (
                      <div className="card list">
                        {cards.map((account) => (
                          <AccountRow key={account.id} account={account} onOpen={() => navigate({ name: 'card', id: account.id })} />
                        ))}
                      </div>
                    )}
                  </section>
                ),
              },
            ]}
          />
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
        </div>
      </SkeletonHandoff>
      {chosen && (
        <>
          <EditAccountModal account={chosen} isOpen={target?.action === 'edit'} onClose={close} />
          <AdjustBalanceModal account={chosen} isOpen={target?.action === 'adjust'} onClose={close} />
          <RemoveAccountDialog account={chosen} isOpen={target?.action === 'remove'} onClose={close} />
        </>
      )}
    </div>
  );
}
