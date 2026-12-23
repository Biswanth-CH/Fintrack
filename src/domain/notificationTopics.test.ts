import { describe, expect, it } from 'vitest';
import type { AppNotification } from '../types/finance';
import { wantedNotifications } from './notificationTopics';

const note = (id: string, kind: string, entityId: string | null = null) => ({ id, kind, entityId }) as AppNotification;

describe('notification switches', () => {
  const all = [note('1', 'budget_near', 'b1'), note('2', 'card_due'), note('3', 'budget_exceeded', 'b2'), note('4', 'something_new')];
  const ids = (list: AppNotification[]) => list.map((each) => each.id);

  it('leaves out switched-off topics and keeps kinds it doesn’t know', () => {
    expect(ids(wantedNotifications(all, [], [], []))).toEqual(['1', '2', '3', '4']);
    expect(ids(wantedNotifications(all, ['budgets'], [], []))).toEqual(['2', '4']);
  });

  it('leaves out alerts about the own limit of a category that shares one', () => {
    const group = { id: 'g', name: 'Living', icon: '', categoryIds: ['c1'], currency: 'INR', limitMinor: 1 };
    expect(ids(wantedNotifications(all, [], [group], [{ id: 'b1', categoryId: 'c1' }, { id: 'b2', categoryId: 'c2' }]))).toEqual(['2', '3', '4']);
  });
});
