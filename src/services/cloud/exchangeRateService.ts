import type { RateQuote } from '../../domain/ledger';
import { getSupabase } from '../../lib/supabaseClient';
import { ensureOk } from './cloudErrors';
import { asRows, decimalText, str } from './rows';

/**
 * Exchange rates sit behind a provider interface so the source can change without touching
 * screens. Rates are SNAPSHOTS with the date they apply to; nothing ever assumes a rate of 1 or
 * makes one up: a missing rate is reported to the screen instead.
 *
 * The only provider today reads the `exchange_rates` table in FinTrack's own Supabase project.
 * Filling that table from an external rates API is a separate, approved step (see
 * notes/PHASES_1_3.md): until then the table is empty and multi-currency totals say so.
 */
export interface RateProvider {
  readonly name: string;
  /** Latest known quote for each currency pair. */
  latest(): Promise<RateQuote[]>;
}

export const supabaseRateProvider: RateProvider = {
  name: 'FinTrack rate table',
  async latest() {
    const data = ensureOk(
      await getSupabase().from('exchange_rates').select('rate_date, base, quote, rate').order('rate_date', { ascending: false }).limit(500),
      'Could not load exchange rates.',
    );
    const seen = new Set<string>();
    const quotes: RateQuote[] = [];
    for (const row of asRows(data)) {
      const pair = `${str(row, 'base')}/${str(row, 'quote')}`;
      const rate = decimalText(row, 'rate');
      if (seen.has(pair) || !rate) continue;
      seen.add(pair);
      quotes.push({ base: str(row, 'base'), quote: str(row, 'quote'), rate, rateDate: str(row, 'rate_date') });
    }
    return quotes;
  },
};

const CACHE_KEY = 'fintrack-rates-v1';

export interface RateSnapshot {
  quotes: RateQuote[];
  /** When this device last received rates from the provider (ISO), or null if never. */
  fetchedAt: string | null;
  /** True when the provider could not be reached and the cached copy is shown. */
  fromCache: boolean;
}

function readCache(): RateSnapshot {
  try {
    const raw = window.localStorage.getItem(CACHE_KEY);
    const parsed: unknown = raw ? JSON.parse(raw) : null;
    if (parsed && typeof parsed === 'object' && Array.isArray((parsed as { quotes?: unknown }).quotes)) {
      const value = parsed as { quotes: RateQuote[]; fetchedAt?: unknown };
      const quotes = value.quotes.filter((q) => typeof q.base === 'string' && typeof q.quote === 'string' && typeof q.rate === 'string' && typeof q.rateDate === 'string');
      return { quotes, fetchedAt: typeof value.fetchedAt === 'string' ? value.fetchedAt : null, fromCache: true };
    }
  } catch {
    // Unreadable cache: behave as if there were none.
  }
  return { quotes: [], fetchedAt: null, fromCache: true };
}

/** Latest rates from the provider, cached on the device for offline use; falls back to the cache. */
export async function loadRates(provider: RateProvider = supabaseRateProvider): Promise<RateSnapshot> {
  try {
    const quotes = await provider.latest();
    const snapshot: RateSnapshot = { quotes, fetchedAt: new Date().toISOString(), fromCache: false };
    try {
      window.localStorage.setItem(CACHE_KEY, JSON.stringify({ quotes, fetchedAt: snapshot.fetchedAt }));
    } catch {
      // Storage full or blocked: rates still work for this session.
    }
    return snapshot;
  } catch {
    return readCache();
  }
}

export function cachedRates(): RateSnapshot {
  return readCache();
}
