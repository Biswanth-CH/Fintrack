import { describe, expect, it } from 'vitest';
import type { AppNotification } from '../types/finance';
import { wantedNotifications } from './notificationTopics';

const note = (id: string, kind: string, entityId: string | null = null) => ({ id, kind, entityId }) as AppNotification;

describe('notification switches', () => {
  const all = [note('1', 'budget_near', 'b1'), note('2', 'card_due'), note('3', 'budget_exceeded', 'b2'), note('4', 'something_new')];
  const ids = (list: AppNotification[]) => list.map((each) => each.id);

  it('leaves out switched-off topics and keeps kinds it doesn’t know', () => {
    expect(ids(wantedNotifications(all, []))).toEqual(['1', '2', '3', '4']);
    expect(ids(wantedNotifications(all, ['budgets']))).toEqual(['2', '4']);
  });
});
