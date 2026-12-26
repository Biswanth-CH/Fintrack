import { describe, expect, it } from 'vitest';
import { defaultSettings, preferencesAfterReset, takenBy, withDependents } from './resets';
import { DEFAULT_UI_PREFERENCES } from './uiPreferences';

describe('resets', () => {
  it('what can’t exist without a part goes with it', () => {
    expect(withDependents(['goals'])).toEqual(['goals']);
    expect(withDependents(['categories'])).toEqual(['transactions', 'budgets', 'recurring', 'categories']);
    expect(withDependents(['accounts'])).toEqual(['transactions', 'recurring', 'accounts']);
    expect(takenBy('recurring', ['categories', 'accounts'])).toEqual(['categories', 'accounts']);
    expect(takenBy('goals', ['categories', 'accounts'])).toEqual([]);
  });

  it('resetting the settings leaves what the person made', () => {
    const settings = defaultSettings();
    expect(settings.home).toEqual(DEFAULT_UI_PREFERENCES.home);
    for (const key of ['savedReports', 'budgetGroups', 'accountStyles', 'followingGoalIds'] as const) expect(key in settings).toBe(false);
  });

  it('clearing data clears the preferences about it', () => {
    expect(Object.keys(preferencesAfterReset(['budgets']))).toEqual(['budgetGroups', 'cheeredMonth']);
    expect(preferencesAfterReset(['transactions'])).toEqual({});
    expect(preferencesAfterReset('everything')).toEqual(DEFAULT_UI_PREFERENCES);
  });
});
