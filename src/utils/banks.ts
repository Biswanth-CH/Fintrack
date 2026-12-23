import type { CurrencyCode } from '../types/money';

/** Banks offered while typing, by the currency they mostly work in. Any other name can be typed too. */
interface Bank {
  name: string;
  /** What is written on the small card. */
  short: string;
  /** Close to the bank's own colour, for a card nobody picked a colour for. */
  color: string;
}

const bank = (name: string, color: string, short = name): Bank => ({ name, short, color });

const BANKS: Record<CurrencyCode, readonly Bank[]> = {
  INR: [
    bank('SBI', '#1B6FC2'),
    bank('HDFC Bank', '#004C8F', 'HDFC'),
    bank('ICICI Bank', '#C2491D', 'ICICI'),
    bank('Axis Bank', '#97144D', 'AXIS'),
    bank('Kotak Mahindra', '#D7182A', 'KOTAK'),
    bank('Punjab National Bank', '#A20A3A', 'PNB'),
    bank('Bank of Baroda', '#E8562A', 'BOB'),
    bank('Canara Bank', '#0E7DBD', 'CANARA'),
    bank('Union Bank', '#C8102E', 'UNION'),
    bank('IDFC FIRST', '#9D1D27', 'IDFC'),
    bank('IndusInd Bank', '#8C2B2B', 'INDUS'),
    bank('Yes Bank', '#0A5CA8', 'YES'),
    bank('Federal Bank', '#0B4EA2', 'FED'),
    bank('IDBI Bank', '#00836C', 'IDBI'),
    bank('Indian Bank', '#21409A', 'INDIAN'),
    bank('Bank of India', '#F07F1B', 'BOI'),
    bank('AU Small Finance', '#6D2077', 'AU'),
    bank('RBL Bank', '#21409A', 'RBL'),
  ],
  USD: [bank('Chase', '#117ACA', 'CHASE'), bank('Bank of America', '#C8102E', 'BOFA'), bank('Wells Fargo', '#B31B1B', 'WELLS'), bank('Citi', '#056DAE', 'CITI'), bank('Capital One', '#004879', 'CAP1'), bank('American Express', '#016FD0', 'AMEX')],
  EUR: [bank('ING', '#E85A00'), bank('BNP Paribas', '#00915A', 'BNP'), bank('Deutsche Bank', '#0018A8', 'DB'), bank('N26', '#2F8F7C'), bank('Revolut', '#2A2E33', 'REV')],
  GBP: [bank('HSBC', '#DB0011'), bank('Barclays', '#0084C2', 'BARC'), bank('Lloyds', '#006A4D', 'LLOYDS'), bank('NatWest', '#42145F', 'NATW'), bank('Monzo', '#E8453A', 'MONZO')],
  AED: [bank('Emirates NBD', '#0B3A70', 'ENBD'), bank('ADCB', '#BE1E2D'), bank('First Abu Dhabi Bank', '#0053A0', 'FAB'), bank('Mashreq', '#E85500', 'MASHREQ')],
  SGD: [bank('DBS', '#E1251B'), bank('OCBC', '#D71920'), bank('UOB', '#0B3B79')],
  AUD: [bank('CommBank', '#F2C200', 'CBA'), bank('Westpac', '#D5002B', 'WBC'), bank('ANZ', '#007DBA'), bank('NAB', '#BE0E1C')],
  CAD: [bank('RBC', '#005DAA'), bank('TD', '#008A00'), bank('Scotiabank', '#D9101A', 'SCOTIA'), bank('BMO', '#0079C1')],
  CHF: [bank('UBS', '#D50000'), bank('Raiffeisen', '#D81E05', 'RAIF')],
  JPY: [bank('MUFG', '#D8000F'), bank('SMBC', '#004831'), bank('Mizuho', '#0A2A86', 'MIZUHO')],
  KWD: [bank('NBK', '#0054A6'), bank('KFH', '#00843D')],
};

const ALL = Object.values(BANKS).flat();
/** Full names people type for a bank listed under its short one. */
const ALIASES: Record<string, string> = {
  'state bank of india': 'SBI',
  'kotak mahindra bank': 'Kotak Mahindra',
  'idfc first bank': 'IDFC FIRST',
  'au small finance bank': 'AU Small Finance',
  'emirates nbd bank': 'Emirates NBD',
};
const same = (a: string, b: string) => a.localeCompare(b, undefined, { sensitivity: 'accent' }) === 0;

/** The bank with this name, or a mark made of the initials of a name FinTrack doesn't know. */
export function bankMark(typed: string): { short: string; color: string | null } | null {
  const name = ALIASES[typed.trim().toLowerCase()] ?? typed.trim();
  if (!name) return null;
  const known = ALL.find((each) => same(each.name, name) || same(each.short, name) || same(each.name, `${name} Bank`));
  if (known) return known;
  const words = name.split(/\s+/);
  const short = words.length === 1 ? [...name].slice(0, 5).join('') : words.slice(0, 4).map((word) => [...word][0] ?? '').join('');
  return { short: short.toLocaleUpperCase(), color: null };
}

/** Banks to offer: those of the currency, narrowed by what is typed (then from every country). */
export function suggestBanks(typed: string, currency: CurrencyCode, limit = 6): string[] {
  const needle = typed.trim().toLocaleLowerCase();
  const local = BANKS[currency] ?? [];
  if (!needle) return local.slice(0, limit).map((each) => each.name);
  const matches = [...local, ...ALL.filter((each) => !local.includes(each))].filter((each) => `${each.name} ${each.short}`.toLocaleLowerCase().includes(needle));
  return [...new Set(matches.map((each) => each.name))].filter((name) => !same(name, typed.trim())).slice(0, limit);
}
