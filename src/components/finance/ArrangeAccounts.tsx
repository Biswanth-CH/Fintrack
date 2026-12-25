import { useState } from 'react';
import { ArrowUpDown } from 'lucide-react';
import { reorderWithin } from '../../domain/uiPreferences';
import { updateUiPreferences } from '../../store/uiPreferencesStore';
import type { Account } from '../../types/finance';
import { Modal } from '../Modal';
import { SortableCards } from '../motion/SortableCards';
import { MiniCard } from './BankCard';

/** A small button beside a picker's label: puts its cards in another order. The first one is chosen at the start. */
export function ArrangeAccounts({ accounts, title, onFirst }: { accounts: readonly Account[]; title: string; onFirst: (id: string) => void }) {
  const [open, setOpen] = useState(false);
  if (accounts.length < 2) return null;
  const move = (ids: string[]) => {
    updateUiPreferences((p) => ({ accountOrder: reorderWithin([...ids.filter((id) => !p.accountOrder.includes(id)), ...p.accountOrder], ids) }));
    if (ids[0] && ids[0] !== accounts[0]?.id) onFirst(ids[0]);
  };
  return (
    <>
      <button type="button" className="arrange-button" aria-label={`Change the order of ${title.toLowerCase()}`} onClick={() => setOpen(true)} data-testid="arrange-accounts">
        <ArrowUpDown size={16} aria-hidden="true" />
      </button>
      <Modal isOpen={open} onClose={() => setOpen(false)} title={`Arrange ${title.toLowerCase()}`} description="The first one is selected by default">
        <SortableCards
          cards={accounts.map((account) => ({
            id: account.id,
            title: account.name,
            content: (
              <span className="arrange-row">
                <MiniCard account={account} />
                <span className="account-choice__name">{account.name}</span>
              </span>
            ),
          }))}
          onReorder={move}
        />
      </Modal>
    </>
  );
}
