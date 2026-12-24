import type { ReactNode } from 'react';
import { InfoLabel } from './InfoNote';

export interface Fact {
  label: string;
  value: ReactNode;
  tone?: 'income' | 'expense';
  /** The figure people came for: larger. */
  strong?: boolean;
  /** How it is worked out, behind a small button. Not for `inline`: a button holds no other button. */
  info?: string;
}

/**
 * One label and one value per line, so amounts never share a row with other amounts.
 * `row` puts two or three short figures side by side, each under its label.
 * `inline` is for use inside a button, where only phrasing elements are allowed.
 */
export function Facts({ items, testId, inline = false, row = false }: { items: readonly (Fact | null | false | undefined)[]; testId?: string; inline?: boolean; row?: boolean }) {
  const List = inline ? 'span' : 'dl';
  const Row = inline ? 'span' : 'div';
  const Label = inline ? 'span' : 'dt';
  const Value = inline ? 'span' : 'dd';
  return (
    <List className={`facts${row ? ' facts--row' : ''}`} data-testid={testId}>
      {items.map(
        (item) =>
          item && (
            <Row key={item.label} className={`facts__row${item.strong ? ' facts__row--strong' : ''}`}>
              <Label className="facts__label">
                {item.info && !inline ? <InfoLabel text={item.label} label={`How ${item.label} is worked out`} info={item.info} /> : item.label}
              </Label>
              <Value className={`facts__value${item.tone ? ` amount--${item.tone}` : ''}`}>{item.value}</Value>
            </Row>
          ),
      )}
    </List>
  );
}
