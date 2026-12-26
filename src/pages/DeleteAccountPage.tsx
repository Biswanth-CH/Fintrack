import { useId, useState } from 'react';
import { useAuth } from '../auth/AuthProvider';
import { PageHeader } from '../components/finance/PageHeader';
import { HoldButton } from '../components/ui/HoldButton';
import { Req } from '../components/ui/Req';
import { DELETE_WORDS } from '../domain/resets';
import { errorMessage } from '../services/cloud/cloudErrors';
import { deleteUserAccount } from '../store/financeStore';
import { refuse } from '../utils/shake';
import type { PageProps } from './pageProps';

/** Profile → Delete account: the person's FinTrack login and everything in it. */
export function DeleteAccountPage({ goBack }: PageProps) {
  const { user, accountDeleted } = useAuth();
  const id = useId();
  const [words, setWords] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const remove = async () => {
    setBusy(true);
    setError(null);
    try {
      await deleteUserAccount(words.trim());
    } catch (cause) {
      setError(refuse(errorMessage(cause)));
      setBusy(false);
      return;
    }
    await accountDeleted();
  };

  return (
    <div className="page">
      <PageHeader title="Delete account" onBack={goBack} />
      <section className="card form">
        <p className="card__text">
          This deletes the login <strong>{user?.email}</strong> with all its transactions, bank accounts, cards, budgets, goals, settings and picture. This can’t be undone.
        </p>
        <p className="card__text">You can sign up again later and start fresh.</p>
        <div className="field">
          <label className="field__label" htmlFor={id}>
            Type {DELETE_WORDS}
            <Req />
          </label>
          <input id={id} className="field__input" value={words} onChange={(event) => setWords(event.target.value)} autoComplete="off" autoCapitalize="characters" autoCorrect="off" spellCheck={false} disabled={busy} data-testid="delete-words" />
        </div>
        {error && (
          <p className="inline-alert" role="alert">
            {error}
          </p>
        )}
        <HoldButton label="Hold to delete" busyLabel="Deleting…" busy={busy} disabled={words.trim() !== DELETE_WORDS} onConfirm={() => void remove()} testId="confirm-delete-account" />
      </section>
    </div>
  );
}
