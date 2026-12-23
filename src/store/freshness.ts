import type { OpType } from './operations';

/**
 * Which server answers may be reused, and for how long. Money (balances, history, totals, budgets,
 * goals, schedules) is always read again after a change. Only two kinds of reuse exist:
 *  - Settings that rarely change (profile, categories, subcategories, card limits) for a few minutes, dropped the
 *    moment this device changes one of them.
 *  - The same report asked for again within a minute (switching tabs), dropped by any change or
 *    reload of the data.
 */
export const SETTINGS_FRESH_MS = 5 * 60_000;
export const REPORT_FRESH_MS = 60_000;
/** Missed recurring dates are also run by the hourly server job; the app asks at most this often. */
export const CATCH_UP_MS = 10 * 60_000;
export const RATES_FRESH_MS = 6 * 60 * 60_000;

const CHANGES_SETTINGS = /^(profile|category|subcategory|card|account)\./;

export function changesSettings(type: OpType | string): boolean {
  return CHANGES_SETTINGS.test(type);
}

/** Remembers when something was last done, and forgets it on request. */
export class Freshness {
  private at = 0;
  private epoch = 0;

  constructor(private readonly maxAgeMs: number) {}

  isFresh(now = Date.now()): boolean {
    return this.at > 0 && now - this.at < this.maxAgeMs;
  }

  /** Call before starting; pass the result to `finish` so a change made meanwhile is not missed. */
  begin(): number {
    return this.epoch;
  }

  finish(started: number, now = Date.now()): void {
    if (started === this.epoch) this.at = now;
  }

  drop(): void {
    this.at = 0;
    this.epoch += 1;
  }
}

/**
 * The last answer to each question, whatever its age: a screen opened again shows it at once and
 * replaces it when the new answer arrives. Emptied when the person leaves.
 */
export class LastSeen {
  private readonly answers = new Map<string, unknown>();

  get<T>(key: string): T | undefined {
    return this.answers.get(key) as T | undefined;
  }

  set(key: string, value: unknown): void {
    this.answers.delete(key);
    this.answers.set(key, value);
    const oldest = this.answers.size > 80 ? this.answers.keys().next().value : undefined;
    if (oldest !== undefined) this.answers.delete(oldest);
  }

  clear(): void {
    this.answers.clear();
  }
}

export const lastSeen = new LastSeen();

/** Answers kept in memory for one version of the data; identical questions share one request. */
export class AnswerCache {
  private version = '';
  private readonly answers = new Map<string, { at: number; answer: Promise<unknown> }>();

  constructor(private readonly maxAgeMs: number) {}

  get<T>(version: string, key: string, load: () => Promise<T>, now = Date.now()): Promise<T> {
    if (version !== this.version) {
      this.answers.clear();
      this.version = version;
    }
    const known = this.answers.get(key);
    if (known && now - known.at < this.maxAgeMs) return known.answer as Promise<T>;
    const answer = load();
    const entry = { at: now, answer };
    this.answers.set(key, entry);
    answer.catch(() => {
      if (this.answers.get(key) === entry) this.answers.delete(key);
    });
    return answer;
  }
}
