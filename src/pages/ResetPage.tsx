import { useEffect, useId, useState } from 'react';
import { Check } from 'lucide-react';
import { PageHeader } from '../components/finance/PageHeader';
import { Modal } from '../components/Modal';
import { SettingsSwitch } from '../components/SettingsRow';
import { HoldButton } from '../components/ui/HoldButton';
import { RESET_PARTS, takenBy, withDependents, type ResetPart } from '../domain/resets';
import { errorMessage, NEEDS_UPDATE } from '../services/cloud/cloudErrors';
import { checkResets, resetData, resetSettings, useFinance } from '../store/financeStore';
import { showToast } from '../store/toastStore';
import { useUiPreferences } from '../store/uiPreferencesStore';
import { refuse } from '../utils/shake';
import type { PageProps } from './pageProps';

type Kind = 'settings' | 'some' | 'everything';
const KINDS: { value: Kind; title: string; hint?: string }[] = [
  { value: 'settings', title: 'Settings', hint: 'Card order, hidden cards, theme and other choices. Your data stays.' },
  { value: 'some', title: 'Choose what to clear' },
  { value: 'everything', title: 'Everything', hint: 'All data, bank accounts and settings. Your login stays.' },
];
const PART_NAME: Record<ResetPart, string> = { transactions: 'Transactions', budgets: 'Budgets', goals: 'Savings goals', recurring: 'Recurring', categories: 'Categories', accounts: 'Accounts and cards' };

/** "transactions, budgets and recurring" */
function listed(parts: readonly ResetPart[]): string {
  const names = parts.map((part) => PART_NAME[part].toLowerCase());
  return names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}` : (names[0] ?? '');
}

/** Profile → Reset: the settings, some of the data, or all of it. */
export function ResetPage({ navigate, goBack }: PageProps) {
  const id = useId();
  const [kind, setKind] = useState<Kind>('settings');
  const [picked, setPicked] = useState<ResetPart[]>([]);
  const [keep, setKeep] = useState(true);
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /** The database can't do this yet. */
  const [old, setOld] = useState(false);
  useEffect(() => {
    let live = true;
    checkResets().then((ready) => live && setOld(!ready), () => undefined); // offline: said when it is tried
    return () => {
      live = false;
    };
  }, []);

  const groups = useUiPreferences((p) => p.budgetGroups.length);
  const budgets = useFinance((s) => s.budgets.length) + groups;
  const goals = useFinance((s) => s.goals.length);
  const recurring = useFinance((s) => s.schedules.length);
  const categories = useFinance((s) => s.categories.filter((c) => c.archivedAt === null).length);
  const accounts = useFinance((s) => s.accounts.filter((a) => a.archivedAt === null).length);
  const counts: Partial<Record<ResetPart, number>> = { budgets, goals, recurring, categories, accounts };

  const going = withDependents(picked);
  const asksBalances = going.includes('transactions') && !going.includes('accounts');
  const blocked = kind !== 'settings' && old;
  const text = {
    settings: 'Your data and PIN stay.',
    some: `This deletes your ${listed(going)}.${going.includes('categories') ? ' You get the starting categories back.' : ''}${going.includes('accounts') ? ' Cash stays, with nothing in it.' : asksBalances ? (keep ? ' Balances stay the same.' : ' Accounts go back to their opening balance.') : ''} This can’t be undone.`,
    everything: 'This deletes all your data, bank accounts and settings. This can’t be undone.',
  }[kind];

  const confirm = async () => {
    setBusy(true);
    setError(null);
    try {
      if (kind === 'settings') await resetSettings();
      else await resetData(kind === 'everything' ? kind : picked, keep);
      setAsking(false);
      showToast(kind === 'settings' ? 'Settings reset' : kind === 'everything' ? 'Everything is reset' : 'Cleared');
      if (kind === 'everything') navigate({ name: 'home' });
      else goBack();
    } catch (cause) {
      setError(refuse(errorMessage(cause)));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="page">
      <PageHeader title="Reset" onBack={goBack} />
      <section className="card form">
        <fieldset className="choices">
          <legend className="visually-hidden">What to reset</legend>
          {KINDS.map(({ value, title, hint }) => (
            <label key={value} className={`choice${kind === value ? ' is-selected' : ''}`}>
              <input type="radio" name={`${id}-kind`} checked={kind === value} onChange={() => setKind(value)} data-testid={`reset-${value}`} />
              <span className="choice__text">
                <span className="choice__title">{title}</span>
                {hint && <span className="choice__hint">{hint}</span>}
              </span>
            </label>
          ))}
        </fieldset>
      </section>

      {kind === 'some' && (
        <section className="card settings-list" aria-label="What to clear">
          {RESET_PARTS.map((part) => {
            const by = picked.includes(part) ? [] : takenBy(part, picked);
            return (
              <button
                key={part}
                type="button"
                role="checkbox"
                aria-checked={going.includes(part)}
                aria-disabled={by.length > 0}
                className="settings-row"
                onClick={() => by.length === 0 && setPicked((current) => (current.includes(part) ? current.filter((each) => each !== part) : [...current, part]))}
                data-testid={`part-${part}`}
              >
                <span className="menu__box" aria-hidden="true">
                  <Check size={14} strokeWidth={3} />
                </span>
                <span className="settings-row__label">
                  {PART_NAME[part]}
                  {by.length > 0 && <span className="settings-row__hint">Goes with {listed(by)}</span>}
                </span>
                {counts[part] !== undefined && <span className="settings-row__value">{counts[part]}</span>}
              </button>
            );
          })}
        </section>
      )}
      {kind === 'some' && asksBalances && (
        <section className="card settings-list" aria-label="Balances">
          <SettingsSwitch label="Keep current balances" hint={keep ? undefined : 'Accounts go back to their opening balance'} checked={keep} onChange={setKeep} testId="keep-balances" />
        </section>
      )}

      {blocked && (
        <p className="inline-alert" role="alert">
          {NEEDS_UPDATE}
        </p>
      )}
      <button
        type="button"
        className="button button--danger button--block"
        disabled={blocked || (kind === 'some' && picked.length === 0)}
        onClick={() => {
          setError(null);
          setAsking(true);
        }}
        data-testid="reset"
      >
        {kind === 'some' ? 'Clear' : 'Reset'}
      </button>

      <Modal isOpen={asking} onClose={() => !busy && setAsking(false)} title={kind === 'settings' ? 'Reset your settings?' : kind === 'everything' ? 'Reset everything?' : 'Clear these?'} description={text}>
        {error && (
          <p className="inline-alert" role="alert">
            {error}
          </p>
        )}
        <div className="modal__actions">
          <button type="button" className="button button--ghost" onClick={() => setAsking(false)} disabled={busy} data-autofocus>
            Cancel
          </button>
          <HoldButton label={kind === 'some' ? 'Hold to clear' : 'Hold to reset'} busyLabel={kind === 'some' ? 'Clearing…' : 'Resetting…'} busy={busy} onConfirm={() => void confirm()} testId="confirm-reset" />
        </div>
      </Modal>
    </div>
  );
}
