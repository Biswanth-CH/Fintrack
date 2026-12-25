import type { ReactNode } from 'react';
import { ArrowUpRight, ChevronRight, type LucideIcon } from 'lucide-react';
import { Switch } from './ui/Switch';

/** A settings line that opens something. */
export function SettingsLink({ icon: Icon, label, value, onOpen, testId }: { icon: LucideIcon; label: string; value?: ReactNode; onOpen: () => void; testId?: string }) {
  return (
    <button type="button" className="settings-row" onClick={onOpen} data-testid={testId}>
      <span className="tx-row__icon">
        <Icon size={20} aria-hidden="true" />
      </span>
      <span className="settings-row__label">{label}</span>
      {value !== undefined && <span className="settings-row__value">{value}</span>}
      <ChevronRight size={18} aria-hidden="true" className="settings-row__chevron" />
    </button>
  );
}

/** A settings line that leads to a website. It opens outside the app, so an installed one stays where it is. */
export function SettingsWebLink({ icon: Icon, label, href, testId }: { icon: LucideIcon; label: string; href: string; testId?: string }) {
  return (
    <a className="settings-row" href={href} target="_blank" rel="noopener noreferrer" data-testid={testId}>
      <span className="tx-row__icon">
        <Icon size={20} aria-hidden="true" />
      </span>
      <span className="settings-row__label">
        {label}
        <span className="visually-hidden"> (opens a website)</span>
      </span>
      <ArrowUpRight size={18} aria-hidden="true" className="settings-row__chevron" />
    </a>
  );
}

/** A settings line with a switch; tapping anywhere on it flips the switch. */
export function SettingsSwitch({ icon: Icon, label, hint, checked, onChange, disabled, testId }: { icon?: LucideIcon; label: string; hint?: string; checked: boolean; disabled?: boolean; onChange: (on: boolean) => void; testId?: string }) {
  return (
    <label className="settings-row">
      {Icon && (
        <span className="tx-row__icon">
          <Icon size={20} aria-hidden="true" />
        </span>
      )}
      <span className="settings-row__label">
        {label}
        {hint && <span className="settings-row__hint">{hint}</span>}
      </span>
      <Switch checked={checked} onChange={onChange} disabled={disabled} testId={testId} />
    </label>
  );
}
