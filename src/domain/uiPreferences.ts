/**
 * How one person likes their screens: card order, hidden cards, which accounts count in the total,
 * chart choices, category order. Pure rules; storage is in store/uiPreferencesStore.ts.
 * These never change financial data: hiding an account from the total leaves the account alone.
 */

export interface CardLayout {
  /** Card ids in the chosen order. Cards missing here (new in an update) keep their default place. */
  order: string[];
  hidden: string[];
}

/** How one account's card looks. Never a full card number: the last four digits at most. */
export interface AccountStyle {
  /** HEX, or null for the colour FinTrack picked. */
  color: string | null;
  owner: string;
  last4: string;
}

export const NO_ACCOUNT_STYLE: AccountStyle = { color: null, owner: '', last4: '' };
export const MAX_OWNER_LENGTH = 26;

export type CategoryChart = 'bar' | 'pie';
export type CategorySort = 'smart' | 'manual';

/** Screens whose cards can be moved and hidden. A detail screen has one layout for all its items. */
export const CARD_SCREENS = ['home', 'analytics', 'accounts', 'account', 'cards', 'card', 'budgets', 'goals', 'goal', 'recurring', 'schedule', 'profile'] as const;
export type CardScreen = (typeof CARD_SCREENS)[number];

export interface UiPreferences extends Record<CardScreen, CardLayout> {
  /** Accounts left OUT of the total balance, so a new account counts until someone says otherwise. */
  excludedAccountIds: string[];
  categoryChart: CategoryChart;
  /** `smart`: most used first. `manual`: the order from Edit categories. */
  categorySort: CategorySort;
  categoryOrder: string[];
  /** Categories kept out of the pickers. They still count everywhere. */
  hiddenCategoryIds: string[];
  /** Last month (YYYY-MM) whose budgets were celebrated, so it happens once. */
  cheeredMonth: string | null;
  /** Colour, owner name and last digits on each account's card, by account id. */
  accountStyles: Record<string, AccountStyle>;
}

function layouts(read: (screen: CardScreen) => CardLayout): Record<CardScreen, CardLayout> {
  return Object.fromEntries(CARD_SCREENS.map((screen) => [screen, read(screen)])) as Record<CardScreen, CardLayout>;
}

export const DEFAULT_UI_PREFERENCES: UiPreferences = {
  ...layouts(() => ({ order: [], hidden: [] })),
  excludedAccountIds: [],
  categoryChart: 'bar',
  categorySort: 'smart',
  categoryOrder: [],
  hiddenCategoryIds: [],
  cheeredMonth: null,
  accountStyles: {},
};

export type PreferenceKey = keyof UiPreferences;
export const PREFERENCE_KEYS = Object.keys(DEFAULT_UI_PREFERENCES) as PreferenceKey[];

const MAX_IDS = 500;

function ids(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return [...new Set(value.filter((item): item is string => typeof item === 'string' && item.length > 0 && item.length <= 64))].slice(0, MAX_IDS);
}

function layout(value: unknown): CardLayout {
  const source = (typeof value === 'object' && value !== null ? value : {}) as Partial<Record<keyof CardLayout, unknown>>;
  return { order: ids(source.order), hidden: ids(source.hidden) };
}

export function normalizeAccountStyle(value: unknown): AccountStyle {
  const source = (typeof value === 'object' && value !== null ? value : {}) as Partial<Record<keyof AccountStyle, unknown>>;
  return {
    color: typeof source.color === 'string' && /^#[0-9a-f]{6}$/i.test(source.color) ? source.color.toUpperCase() : null,
    owner: typeof source.owner === 'string' ? source.owner.trim().slice(0, MAX_OWNER_LENGTH) : '',
    last4: typeof source.last4 === 'string' && /^\d{1,4}$/.test(source.last4) ? source.last4 : '',
  };
}

/** Accounts whose card was left as it came are not kept. */
function accountStyles(value: unknown): Record<string, AccountStyle> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return {};
  return Object.fromEntries(
    Object.entries(value)
      .filter(([id]) => id.length > 0 && id.length <= 64)
      .slice(0, 200)
      .map(([id, style]) => [id, normalizeAccountStyle(style)] as const)
      .filter(([, style]) => style.color !== null || style.owner !== '' || style.last4 !== ''),
  );
}

export function withAccountStyle(styles: Record<string, AccountStyle>, id: string, style: AccountStyle): Record<string, AccountStyle> {
  return accountStyles({ ...styles, [id]: style });
}

/** Reads saved preferences of any age: unknown or damaged parts fall back to the default. */
export function normalizeUiPreferences(value: unknown): UiPreferences {
  const source = (typeof value === 'object' && value !== null ? value : {}) as Partial<Record<keyof UiPreferences, unknown>>;
  return {
    ...layouts((screen) => layout(source[screen])),
    excludedAccountIds: ids(source.excludedAccountIds),
    categoryChart: source.categoryChart === 'pie' ? 'pie' : 'bar',
    categorySort: source.categorySort === 'manual' ? 'manual' : 'smart',
    categoryOrder: ids(source.categoryOrder),
    hiddenCategoryIds: ids(source.hiddenCategoryIds),
    cheeredMonth: typeof source.cheeredMonth === 'string' && /^\d{4}-\d{2}$/.test(source.cheeredMonth) ? source.cheeredMonth : null,
    accountStyles: accountStyles(source.accountStyles),
  };
}

export function changedPreferences(before: UiPreferences, after: UiPreferences): PreferenceKey[] {
  return PREFERENCE_KEYS.filter((key) => JSON.stringify(before[key]) !== JSON.stringify(after[key]));
}

/** The server's copy over this device's, except settings changed here that are not saved yet. */
export function mergePreferences(local: UiPreferences, remote: Record<string, unknown>, unsaved: readonly PreferenceKey[]): UiPreferences {
  const fromServer = Object.fromEntries(Object.entries(remote).filter(([key]) => !unsaved.some((name) => name === key)));
  return normalizeUiPreferences({ ...local, ...fromServer });
}

/**
 * Puts `available` ids in the saved order. One that was never placed goes right after the item it
 * follows by default, so a new card appears where it was designed to be.
 */
export function orderIds(available: readonly string[], saved: readonly string[]): string[] {
  const result = saved.filter((id) => available.includes(id));
  available.forEach((id, index) => {
    if (result.includes(id)) return;
    let at = 0;
    for (let before = index - 1; before >= 0; before -= 1) {
      const found = result.indexOf(available[before] ?? '');
      if (found >= 0) {
        at = found + 1;
        break;
      }
    }
    result.splice(at, 0, id);
  });
  return result;
}

/** Visible and hidden cards of a screen, both in order. */
export function arrangeCards(available: readonly string[], saved: CardLayout): { visible: string[]; hidden: string[] } {
  const ordered = orderIds(available, saved.order);
  return { visible: ordered.filter((id) => !saved.hidden.includes(id)), hidden: ordered.filter((id) => saved.hidden.includes(id)) };
}

/**
 * Saves a new order of some cards while the others (hidden ones, cards of another section) keep
 * their place.
 */
export function reorderWithin(current: readonly string[], next: readonly string[]): string[] {
  const queue = [...next];
  const merged = current.map((id) => (next.includes(id) ? (queue.shift() ?? id) : id));
  return [...merged, ...queue];
}

export function toggleId(list: readonly string[], id: string, on: boolean): string[] {
  return on ? (list.includes(id) ? [...list] : [...list, id]) : list.filter((item) => item !== id);
}

/** Accounts that count in the total. Cards are liabilities and never do. */
export function accountsInTotal<T extends { id: string; kind: string; archivedAt: string | null }>(accounts: readonly T[], excluded: readonly string[]): T[] {
  return accounts.filter((account) => account.archivedAt === null && account.kind !== 'credit_card' && !excluded.includes(account.id));
}

/**
 * Category order for pickers. Smart: how often it was used, with recent uses counting more (a use
 * loses half its weight every 30 days). Ties and unused ones keep their given order.
 */
export function rankCategories<T extends { id: string }>(categories: readonly T[], uses: readonly { categoryId: string | null; occurredOn: string }[], today: string): T[] {
  const now = Date.parse(`${today}T00:00:00Z`);
  const score = new Map<string, number>();
  for (const { categoryId, occurredOn } of uses) {
    if (!categoryId) continue;
    const age = Math.max(0, (now - Date.parse(`${occurredOn}T00:00:00Z`)) / 86_400_000);
    if (Number.isNaN(age)) continue;
    score.set(categoryId, (score.get(categoryId) ?? 0) + 0.5 ** (age / 30));
  }
  return categories
    .map((category, index) => ({ category, index, score: score.get(category.id) ?? 0 }))
    .sort((a, b) => b.score - a.score || a.index - b.index)
    .map((entry) => entry.category);
}

/** Earlier descriptions that match what is being typed: starts-with first, then the most used. */
export function suggestDescriptions(typed: string, history: readonly { description: string; occurredOn: string }[], limit = 5): string[] {
  const needle = typed.trim().toLocaleLowerCase();
  if (needle.length === 0) return [];
  const found = new Map<string, { text: string; count: number; last: string }>();
  for (const { description, occurredOn } of history) {
    const text = description.trim();
    const key = text.toLocaleLowerCase();
    if (!key.includes(needle) || key === needle) continue;
    const seen = found.get(key);
    if (!seen) found.set(key, { text, count: 1, last: occurredOn });
    else {
      seen.count += 1;
      if (occurredOn > seen.last) Object.assign(seen, { last: occurredOn, text });
    }
  }
  return [...found.entries()]
    .sort(([a, x], [b, y]) => Number(b.startsWith(needle)) - Number(a.startsWith(needle)) || y.count - x.count || y.last.localeCompare(x.last))
    .slice(0, limit)
    .map(([, value]) => value.text);
}
