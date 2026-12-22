import { describe, expect, it } from 'vitest';
import { AnswerCache, changesSettings, Freshness } from './freshness';

describe('reusing server answers', () => {
  it('knows which changes touch rarely changing settings', () => {
    expect(['profile.update', 'category.update', 'card.update', 'account.remove'].every(changesSettings)).toBe(true);
    expect(['transaction.saveEntry', 'budget.set', 'goal.save', 'schedule.save'].some(changesSettings)).toBe(false);
  });

  it('expires, and a change during a load is not lost', () => {
    const settings = new Freshness(1000);
    expect(settings.isFresh(5000)).toBe(false);
    settings.finish(settings.begin(), 5000);
    expect(settings.isFresh(5999)).toBe(true);
    expect(settings.isFresh(6000)).toBe(false);
    const started = settings.begin();
    settings.drop();
    settings.finish(started, 7000);
    expect(settings.isFresh(7001)).toBe(false);
  });

  it('asks once for the same report, again after a change or a while, and never keeps a failure', async () => {
    const cache = new AnswerCache(1000);
    let asked = 0;
    const load = () => Promise.resolve((asked += 1));
    expect(await Promise.all([cache.get('v1', 'a', load, 0), cache.get('v1', 'a', load, 10)])).toEqual([1, 1]);
    expect(await cache.get('v1', 'b', load, 10)).toBe(2);
    expect(await cache.get('v2', 'a', load, 20)).toBe(3);
    expect(await cache.get('v2', 'a', load, 1020)).toBe(4);
    await expect(cache.get('v2', 'c', () => Promise.reject(new Error('down')), 1030)).rejects.toThrow('down');
    expect(await cache.get('v2', 'c', load, 1031)).toBe(5);
  });
});
