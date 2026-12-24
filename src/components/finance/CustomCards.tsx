import { useEffect, useLayoutEffect, useRef, type ReactNode } from 'react';
import { EyeOff, Plus } from 'lucide-react';
import { EmptyNote } from '../EmptyNote';
import { arrangeCards, orderIds, reorderWithin, toggleId, type CardScreen } from '../../domain/uiPreferences';
import { updateUiPreferences, useUiPreferences } from '../../store/uiPreferencesStore';
import { EASE_MOVE, prefersReducedMotion } from '../../utils/motion';
import { EditableCards, type EditableCard } from '../motion/EditableCards';

export type CustomCard = EditableCard;

interface CustomCardsProps {
  screen: CardScreen;
  /** Every card of this screen (or section), in its default order. */
  cards: readonly CustomCard[];
  editing: boolean;
  onDone: () => void;
  /** More choices about the cards, shown in the edit mode. */
  settings?: ReactNode;
}

/** A screen's cards in the person's own order, with an edit mode to move, hide and restore them. */
export function CustomCards({ screen, cards, editing, onDone, settings }: CustomCardsProps) {
  const layout = useUiPreferences((p) => p[screen]);
  const ids = cards.map((card) => card.id);
  const { visible, hidden } = arrangeCards(ids, layout);
  const byId = new Map(cards.map((card) => [card.id, card]));
  const pick = (list: readonly string[]) => list.map((id) => byId.get(id)).filter((card): card is CustomCard => card !== undefined);

  const reorder = (next: string[]) =>
    updateUiPreferences((current) => ({
      [screen]: { ...current[screen], order: reorderWithin([...orderIds(ids, current[screen].order), ...current[screen].order.filter((id) => !ids.includes(id))], next) },
    }));
  const root = useRef<HTMLDivElement>(null);
  /** Where each card was when one was hidden or brought back. */
  const before = useRef<Map<string, DOMRect> | null>(null);
  const items = () => [...(root.current?.querySelectorAll<HTMLElement>('[data-card]') ?? [])];
  const setHidden = (id: string, hide: boolean) => {
    before.current = new Map(items().map((node) => [node.dataset.card ?? '', node.getBoundingClientRect()]));
    updateUiPreferences((current) => ({ [screen]: { ...current[screen], hidden: toggleId(current[screen].hidden, id, hide) } }));
  };
  // The card goes down to the hidden ones, or up to its place again, and the hidden ones close up. The visible ones do that themselves.
  useLayoutEffect(() => {
    const old = before.current;
    before.current = null;
    if (!old || prefersReducedMotion()) return;
    for (const node of items()) {
      const id = node.dataset.card ?? '';
      const from = old.get(id);
      const moved = node.closest('.hidden-cards') !== null || !lastVisible.current.includes(id);
      if (!from || !moved || typeof node.animate !== 'function') continue;
      const to = node.getBoundingClientRect();
      if (from.left === to.left && from.top === to.top) continue;
      node.animate([{ transform: `translate3d(${from.left - to.left}px, ${from.top - to.top}px, 0)`, zIndex: 4 }, { transform: 'none', zIndex: 4 }], { duration: 300, easing: EASE_MOVE });
    }
  }, [hidden.join('|')]);
  const lastVisible = useRef(visible);
  useEffect(() => {
    lastVisible.current = visible;
  });
  const reset = () =>
    updateUiPreferences((current) => ({
      [screen]: { order: current[screen].order.filter((id) => !ids.includes(id)), hidden: current[screen].hidden.filter((id) => !ids.includes(id)) },
    }));

  return (
    <div ref={root} className="custom-cards">
      {editing && (
        <div className="edit-bar" role="region" aria-label="Edit cards" data-testid="edit-bar">
          <button type="button" className="link-button" onClick={reset} data-testid="reset-cards">
            Reset
          </button>
          <p className="edit-bar__text">Hold and drag to move</p>
          <button type="button" className="edit-bar__done" onClick={onDone} data-testid="done-editing">
            Done
          </button>
        </div>
      )}
      {editing && settings}
      <EditableCards cards={pick(visible)} editing={editing} onReorder={reorder} onHide={(id) => setHidden(id, true)} />
      {visible.length === 0 && !editing && <section className="card"><EmptyNote icon={EyeOff} text="All cards are hidden. Tap Edit to bring one back." /></section>}
      {editing && hidden.length > 0 && (
        <section className="hidden-cards" aria-label="Hidden cards" data-testid="hidden-cards">
          <h2 className="group__title">Hidden</h2>
          <div className="sortable sortable--paired hidden-cards__list">
            {pick(hidden).map((card) => (
              <div key={card.id} className={`sortable__item${card.half ? ' is-half' : ''}`} data-card={card.id}>
                <div className="sortable__content" {...({ inert: '' } as object)}>
                  {card.content}
                </div>
                <button type="button" className="sortable__hide hidden-cards__add" aria-label={`Show ${card.title}`} onClick={() => setHidden(card.id, false)} data-testid={`show-${card.id}`}>
                  <span>
                    <Plus size={16} strokeWidth={3} aria-hidden="true" />
                  </span>
                </button>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
