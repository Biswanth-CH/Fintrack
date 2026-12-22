import type { ReactNode } from 'react';
import { Check, Eye, RotateCcw } from 'lucide-react';
import { arrangeCards, orderIds, reorderWithin, toggleId, type CardScreen } from '../../domain/uiPreferences';
import { updateUiPreferences, useUiPreferences } from '../../store/uiPreferencesStore';
import { SortableCards } from '../motion/SortableCards';

export interface CustomCard {
  id: string;
  title: string;
  content: ReactNode;
  /** May share a row with the next card when that one may too. Alone, it takes the full width. */
  half?: boolean;
}

/** Keeps `half` only on cards that really sit next to a partner. */
function pairUp(cards: readonly CustomCard[]): CustomCard[] {
  let partner = false;
  return cards.map((card, index) => {
    const second = partner;
    partner = !second && card.half === true && cards[index + 1]?.half === true;
    return { ...card, half: second || partner };
  });
}

interface CustomCardsProps {
  screen: CardScreen;
  /** Every card of this screen (or section), in its default order. */
  cards: readonly CustomCard[];
  editing: boolean;
  onDone: () => void;
}

/** A screen's cards in the person's own order, with an edit mode to move, hide and restore them. */
export function CustomCards({ screen, cards, editing, onDone }: CustomCardsProps) {
  const layout = useUiPreferences((p) => p[screen]);
  const ids = cards.map((card) => card.id);
  const { visible, hidden } = arrangeCards(ids, layout);
  const byId = new Map(cards.map((card) => [card.id, card]));
  const pick = (list: readonly string[]) => list.map((id) => byId.get(id)).filter((card): card is CustomCard => card !== undefined);

  const reorder = (next: string[]) =>
    updateUiPreferences((current) => ({
      [screen]: { ...current[screen], order: reorderWithin([...orderIds(ids, current[screen].order), ...current[screen].order.filter((id) => !ids.includes(id))], next) },
    }));
  const setHidden = (id: string, hide: boolean) => updateUiPreferences((current) => ({ [screen]: { ...current[screen], hidden: toggleId(current[screen].hidden, id, hide) } }));
  const reset = () =>
    updateUiPreferences((current) => ({
      [screen]: { order: current[screen].order.filter((id) => !ids.includes(id)), hidden: current[screen].hidden.filter((id) => !ids.includes(id)) },
    }));

  return (
    <>
      {editing && (
        <div className="edit-bar" role="region" aria-label="Edit cards" data-testid="edit-bar">
          <p className="edit-bar__text">Drag the dots to move a card. Hidden cards wait at the bottom.</p>
          <div className="edit-bar__actions">
            <button type="button" className="button button--ghost button--small" onClick={reset} data-testid="reset-cards">
              <RotateCcw size={16} aria-hidden="true" /> Reset
            </button>
            <button type="button" className="button button--primary button--small" onClick={onDone} data-testid="done-editing">
              <Check size={16} aria-hidden="true" /> Done
            </button>
          </div>
        </div>
      )}
      <SortableCards cards={pairUp(pick(visible))} editing={editing} onReorder={reorder} onHide={(id) => setHidden(id, true)} className={editing ? '' : 'cascade'} />
      {visible.length === 0 && !editing && <p className="inline-note">Every card here is hidden. Edit the cards to bring one back.</p>}
      {editing && hidden.length > 0 && (
        <section className="card hidden-cards" aria-label="Hidden cards" data-testid="hidden-cards">
          <h2 className="card__title">Hidden cards</h2>
          {pick(hidden).map((card) => (
            <div key={card.id} className="hidden-cards__row">
              <span>{card.title}</span>
              <button type="button" className="button button--ghost button--small" onClick={() => setHidden(card.id, false)} data-testid={`show-${card.id}`}>
                <Eye size={16} aria-hidden="true" /> Show
              </button>
            </div>
          ))}
        </section>
      )}
    </>
  );
}
