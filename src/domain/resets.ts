import { DEFAULT_UI_PREFERENCES, PREFERENCE_KEYS, type PreferenceKey, type UiPreferences } from './uiPreferences';

/** What can be cleared on its own, in the order it is listed. The database has the same rules (reset_data). */
export const RESET_PARTS = ['transactions', 'budgets', 'goals', 'recurring', 'categories', 'accounts'] as const;
export type ResetPart = (typeof RESET_PARTS)[number];

/** What can't exist without a part goes along with it. */
const TAKES_ALONG: Partial<Record<ResetPart, readonly ResetPart[]>> = {
  categories: ['transactions', 'budgets', 'recurring'],
  accounts: ['transactions', 'recurring'],
};

/** Everything that goes when these are picked. */
export function withDependents(picked: readonly ResetPart[]): ResetPart[] {
  return RESET_PARTS.filter((part) => picked.includes(part) || picked.some((each) => TAKES_ALONG[each]?.includes(part)));
}

/** The picked parts that take this one along. */
export function takenBy(part: ResetPart, picked: readonly ResetPart[]): ResetPart[] {
  return RESET_PARTS.filter((each) => picked.includes(each) && TAKES_ALONG[each]?.includes(part) === true);
}

/** Changes waiting on this device that belong to a part, by what they change (store/operations.ts). */
export const PART_ENTITIES: Record<ResetPart, readonly string[]> = {
  transactions: ['transaction'],
  budgets: ['budget'],
  goals: ['goal'],
  recurring: ['schedule'],
  categories: ['category', 'subcategory'],
  accounts: ['account'],
};

/** Saved with the settings, but made or typed in by the person: resetting the settings leaves them. */
const NOT_SETTINGS: readonly PreferenceKey[] = ['accountStyles', 'budgetGroups', 'savedReports', 'followingGoalIds', 'cheeredGoalIds', 'cheeredMonth', 'firstAccountSkipped'];

const defaults = (keys: readonly PreferenceKey[]): Partial<UiPreferences> => Object.fromEntries(keys.map((key) => [key, DEFAULT_UI_PREFERENCES[key]]));

export const defaultSettings = (): Partial<UiPreferences> => defaults(PREFERENCE_KEYS.filter((key) => !NOT_SETTINGS.includes(key)));

const PART_PREFERENCES: Partial<Record<ResetPart, readonly PreferenceKey[]>> = {
  budgets: ['budgetGroups', 'cheeredMonth'],
  goals: ['followingGoalIds', 'cheeredGoalIds'],
  categories: ['categorySort', 'categoryOrder', 'hiddenCategoryIds'],
  // A goal can't follow an account that is gone.
  accounts: ['excludedAccountIds', 'accountStyles', 'accountOrder', 'followingGoalIds', 'cheeredGoalIds'],
};

/** The preferences that are about what was cleared. */
export function preferencesAfterReset(parts: readonly ResetPart[] | 'everything'): Partial<UiPreferences> {
  return parts === 'everything' ? { ...DEFAULT_UI_PREFERENCES } : defaults(parts.flatMap((part) => PART_PREFERENCES[part] ?? []));
}

export const DELETE_WORDS = 'DELETE MY ACCOUNT';
