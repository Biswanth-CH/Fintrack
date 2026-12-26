/**
 * How one person likes their screens: card order, hidden cards, which accounts count in the total,
 * chart choices, category order. Pure rules; storage is in store/uiPreferencesStore.ts.
 * These never change financial data: hiding an account from the total leaves the account alone.
 */

import { normalizeSavedReports, type SavedReport } from './savedReports';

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
  /** The bank it is with, e.g. "SBI". The account's own name stays separate. */
  bank: string;
}

/** Expense categories that share one monthly limit. Their transactions keep their own category. */
export interface BudgetGroup {
  id: string;
  name: string;
  icon: string;
  categoryIds: string[];
  currency: string;
  limitMinor: number;
}

/** Kinds of notification that can be switched off. */
export const NOTIFICATION_TOPICS = ['budgets', 'upcoming', 'recurring', 'cards', 'goals', 'accounts'] as const;
export type NotificationTopic = (typeof NOTIFICATION_TOPICS)[number];

export const NO_ACCOUNT_STYLE: AccountStyle = { color: null, owner: '', last4: '', bank: '' };
export const MAX_OWNER_LENGTH = 60;
export const MAX_BANK_LENGTH = 30;
export const MAX_GROUP_NAME = 40;

/** Budgets listed on Home's card before "Show all". */
export const MAX_BUDGET_ROWS = 10;
export type BudgetRows = number | 'all';

export type CategorySort = 'smart' | 'manual';

/** Screens whose cards can be moved and hidden. A detail screen has one layout for all its items. */
/** Screens the app can open on: the tabs, then the sections behind them. */
export const OPEN_SCREENS = ['home', 'analytics', 'add', 'transactions', 'profile', 'accounts', 'cards', 'budgets', 'goals', 'recurring'] as const;
export type OpenScreen = (typeof OPEN_SCREENS)[number];

export const CARD_SCREENS = ['home', 'analytics', 'accounts', 'account', 'cards', 'card', 'budgets', 'goals', 'goal', 'recurring', 'schedule', 'profile'] as const;
export type CardScreen = (typeof CARD_SCREENS)[number];

export interface UiPreferences extends Record<CardScreen, CardLayout> {
  /** Accounts left OUT of the total balance, so a new account counts until someone says otherwise. */
  excludedAccountIds: string[];
  /** Charts switched by hand, by card id. Every other chart shows bars, or a line when it is one of LINE_FIRST. */
  pieCharts: string[];
  lineCharts: string[];
  barCharts: string[];
  /** Charts that show percentages instead of amounts. */
  percentCharts: string[];
  /** `smart`: most used first. `manual`: the order from Edit categories. */
  categorySort: CategorySort;
  categoryOrder: string[];
  /** Categories kept out of the pickers. They still count everywhere. */
  hiddenCategoryIds: string[];
  /** Shows subcategories, unless switched off: then the ones there are stay as they are, out of sight. (`subcategories` was the older switch, off at first.) */
  subcategoriesOn: boolean;
  /** Last month (YYYY-MM) whose budgets were celebrated, so it happens once. */
  cheeredMonth: string | null;
  /** Colour, owner name and last digits on each account's card, by account id. */
  accountStyles: Record<string, AccountStyle>;
  /** The order of the account cards in the pickers. The first one of a payment method is chosen at the start. */
  accountOrder: string[];
  budgetGroups: BudgetGroup[];
  savedReports: SavedReport[];
  /** Topics switched off, so a kind added later starts switched on. */
  mutedTopics: NotificationTopic[];
  /** Shows dots instead of what accounts, cards and goals hold. */
  hideBalances: boolean;
  /** Leaves balance adjustments out of the lists of transactions. They still count. */
  hideAdjustments: boolean;
  /** The same for the opening balances of accounts. */
  hideOpeningBalances: boolean;
  /** Goals whose progress is the balance of the account they are linked to (domain/plans.ts, followGoals). */
  followingGoalIds: string[];
  /** Those of them whose reaching the target was celebrated, until they fall below it again. */
  cheeredGoalIds: string[];
  homeBudgetRows: BudgetRows;
  /** The screen the app opens on (utils/openingScreen.ts). */
  openOn: OpenScreen;
  /** Theme "System" was picked by hand. The profile starts as "system" for everyone, which alone means dark (utils/theme.ts, chosenTheme). */
  followsDeviceTheme: boolean;
  /** Home no longer asks for a first account. */
  firstAccountSkipped: boolean;
}

function layouts(read: (screen: CardScreen) => CardLayout): Record<CardScreen, CardLayout> {
  return Object.fromEntries(CARD_SCREENS.map((screen) => [screen, read(screen)])) as Record<CardScreen, CardLayout>;
}

export const DEFAULT_UI_PREFERENCES: UiPreferences = {
  ...layouts(() => ({ order: [], hidden: [] })),
  excludedAccountIds: [],
  pieCharts: [],
  lineCharts: [],
  barCharts: [],
  percentCharts: [],
  categorySort: 'smart',
  categoryOrder: [],
  hiddenCategoryIds: [],
  subcategoriesOn: true,
  cheeredMonth: null,
  accountStyles: {},
  accountOrder: [],
  budgetGroups: [],
  savedReports: [],
  mutedTopics: [],
  hideBalances: false,
  hideAdjustments: false,
  hideOpeningBalances: false,
  followingGoalIds: [],
  cheeredGoalIds: [],
  homeBudgetRows: 3,
  openOn: 'home',
  followsDeviceTheme: false,
  firstAccountSkipped: false,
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
    bank: typeof source.bank === 'string' ? source.bank.trim().slice(0, MAX_BANK_LENGTH) : '',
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
      .filter(([, style]) => style.color !== null || style.owner !== '' || style.last4 !== '' || style.bank !== ''),
  );
}

export function withAccountStyle(styles: Record<string, AccountStyle>, id: string, style: AccountStyle): Record<string, AccountStyle> {
  return accountStyles({ ...styles, [id]: style });
}

/** Damaged groups are dropped, and a category is only ever in one group (the first that has it). */
export function normalizeBudgetGroups(value: unknown): BudgetGroup[] {
  if (!Array.isArray(value)) return [];
  const taken = new Set<string>();
  return value.slice(0, 50).flatMap((item: unknown) => {
    const source = (typeof item === 'object' && item !== null ? item : {}) as Partial<Record<keyof BudgetGroup, unknown>>;
    const { id, icon, currency, limitMinor } = source;
    const name = typeof source.name === 'string' ? source.name.trim().slice(0, MAX_GROUP_NAME) : '';
    if (typeof id !== 'string' || !id || id.length > 64 || !name || typeof currency !== 'string' || !/^[A-Z]{3}$/.test(currency)) return [];
    if (typeof limitMinor !== 'number' || !Number.isSafeInteger(limitMinor) || limitMinor < 0) return [];
    const categoryIds = ids(source.categoryIds).filter((each) => !taken.has(each));
    if (categoryIds.length === 0) return [];
    categoryIds.forEach((each) => taken.add(each));
    return [{ id, name, icon: typeof icon === 'string' && icon.length <= 64 ? icon : '', categoryIds, currency, limitMinor }];
  });
}

/** Adds or replaces a group; its categories leave any other group. */
export function withBudgetGroup(groups: readonly BudgetGroup[], group: BudgetGroup): BudgetGroup[] {
  const others = groups.map((each) => (each.id === group.id ? group : { ...each, categoryIds: each.categoryIds.filter((id) => !group.categoryIds.includes(id)) }));
  return normalizeBudgetGroups(groups.some((each) => each.id === group.id) ? others : [...others, group]);
}

function budgetRows(value: unknown): BudgetRows {
  if (value === 'all') return value;
  return typeof value === 'number' && Number.isInteger(value) && value >= 1 && value <= MAX_BUDGET_ROWS ? value : DEFAULT_UI_PREFERENCES.homeBudgetRows;
}

/** What is left of the settings once a category is gone. A group without categories goes too. */
export function withoutCategory(preferences: UiPreferences, id: string): Partial<UiPreferences> {
  return {
    categoryOrder: preferences.categoryOrder.filter((each) => each !== id),
    hiddenCategoryIds: preferences.hiddenCategoryIds.filter((each) => each !== id),
    budgetGroups: preferences.budgetGroups.map((group) => ({ ...group, categoryIds: group.categoryIds.filter((each) => each !== id) })).filter((group) => group.categoryIds.length > 0),
  };
}

export type ChartKind = 'bar' | 'line' | 'pie';
type ChartKinds = Pick<UiPreferences, 'pieCharts' | 'lineCharts' | 'barCharts'>;

/** Charts that are a line until someone chooses bars: Income and expense. */
const LINE_FIRST: readonly string[] = ['overview.compare'];
/** The same for a pie: Income by source. */
const PIE_FIRST: readonly string[] = ['income.source'];

export function chartKind(preferences: ChartKinds, id: string): ChartKind {
  if (preferences.pieCharts.includes(id)) return 'pie';
  if (preferences.lineCharts.includes(id)) return 'line';
  if (preferences.barCharts.includes(id)) return 'bar';
  return LINE_FIRST.includes(id) ? 'line' : PIE_FIRST.includes(id) ? 'pie' : 'bar';
}

export function withChartKind(preferences: ChartKinds, id: string, kind: ChartKind): ChartKinds {
  return { pieCharts: toggleId(preferences.pieCharts, id, kind === 'pie'), lineCharts: toggleId(preferences.lineCharts, id, kind === 'line'), barCharts: toggleId(preferences.barCharts, id, kind === 'bar') };
}

export function withPercent(preferences: Pick<UiPreferences, 'percentCharts'>, id: string, on: boolean): Pick<UiPreferences, 'percentCharts'> {
  return { percentCharts: toggleId(preferences.percentCharts, id, on) };
}

/** Reads saved preferences of any age: unknown or damaged parts fall back to the default. */
export function normalizeUiPreferences(value: unknown): UiPreferences {
  const source = (typeof value === 'object' && value !== null ? value : {}) as Partial<Record<keyof UiPreferences, unknown>>;
  return {
    ...layouts((screen) => layout(source[screen])),
    excludedAccountIds: ids(source.excludedAccountIds),
    pieCharts: ids(source.pieCharts),
    lineCharts: ids(source.lineCharts),
    barCharts: ids(source.barCharts),
    percentCharts: ids(source.percentCharts),
    categorySort: source.categorySort === 'manual' ? 'manual' : 'smart',
    categoryOrder: ids(source.categoryOrder),
    hiddenCategoryIds: ids(source.hiddenCategoryIds),
    subcategoriesOn: source.subcategoriesOn !== false,
    cheeredMonth: typeof source.cheeredMonth === 'string' && /^\d{4}-\d{2}$/.test(source.cheeredMonth) ? source.cheeredMonth : null,
    accountStyles: accountStyles(source.accountStyles),
    accountOrder: ids(source.accountOrder),
    budgetGroups: normalizeBudgetGroups(source.budgetGroups),
    savedReports: normalizeSavedReports(source.savedReports),
    mutedTopics: NOTIFICATION_TOPICS.filter((topic) => ids(source.mutedTopics).includes(topic)),
    hideBalances: source.hideBalances === true,
    hideAdjustments: source.hideAdjustments === true,
    hideOpeningBalances: source.hideOpeningBalances === true,
    followingGoalIds: ids(source.followingGoalIds),
    cheeredGoalIds: ids(source.cheeredGoalIds),
    homeBudgetRows: budgetRows(source.homeBudgetRows),
    openOn: OPEN_SCREENS.find((screen) => screen === source.openOn) ?? 'home',
    followsDeviceTheme: source.followsDeviceTheme === true,
    firstAccountSkipped: source.firstAccountSkipped === true,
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
