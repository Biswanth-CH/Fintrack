import { getSupabase } from '../../lib/supabaseClient';
import type { CreditCardDetails, DateKey } from '../../types/finance';
import type { MinorUnits } from '../../types/money';
import { ensureOk } from './cloudErrors';
import { asRows, minor, minorOrNull, str } from './rows';

export async function listCardDetails(): Promise<CreditCardDetails[]> {
  const data = ensureOk(await getSupabase().from('credit_card_details').select('account_id, credit_limit_minor, statement_day, due_day, notes'), 'Could not load card details.');
  return asRows(data).map((row) => ({
    accountId: str(row, 'account_id'),
    creditLimitMinor: minor(row, 'credit_limit_minor'),
    statementDay: minorOrNull(row, 'statement_day'),
    dueDay: minorOrNull(row, 'due_day'),
    notes: str(row, 'notes'),
  }));
}

export interface NewCard {
  id: string;
  name: string;
  currency: string;
  creditLimitMinor: MinorUnits;
  outstandingMinor: MinorUnits;
  statementDay: number | null;
  dueDay: number | null;
  notes: string;
}

/** Creates the card account, its details and any opening outstanding balance in one transaction. */
export async function createCard(input: NewCard, operationId: string): Promise<void> {
  ensureOk(
    await getSupabase().rpc('create_credit_card', {
      p_id: input.id,
      p_name: input.name,
      p_currency: input.currency,
      p_credit_limit_minor: input.creditLimitMinor,
      p_outstanding_minor: input.outstandingMinor,
      p_statement_day: input.statementDay,
      p_due_day: input.dueDay,
      p_notes: input.notes,
      p_operation_id: operationId,
    }),
    'Could not add the card.',
  );
}

export interface CardUpdate {
  id: string;
  name: string;
  creditLimitMinor: MinorUnits;
  statementDay: number | null;
  dueDay: number | null;
  notes: string;
  expectedVersion: number;
}

export async function updateCard(input: CardUpdate, operationId: string): Promise<void> {
  ensureOk(
    await getSupabase().rpc('update_credit_card', {
      p_id: input.id,
      p_name: input.name,
      p_credit_limit_minor: input.creditLimitMinor,
      p_statement_day: input.statementDay,
      p_due_day: input.dueDay,
      p_notes: input.notes,
      p_expected_version: input.expectedVersion,
      p_operation_id: operationId,
    }),
    'Could not save the card.',
  );
}

export interface CardPayment {
  cardId: string;
  fromAccountId: string;
  /** Credited to the card, in the card's currency. */
  amountMinor: MinorUnits;
  /** Taken from the source account (only for a different currency). */
  fromAmountMinor: MinorUnits | null;
  occurredOn: DateKey;
  notes: string;
}

/** A liability settlement: source account −, card +, never an expense. */
export async function payCard(id: string, payment: CardPayment, expectedVersion: number | null, operationId: string): Promise<void> {
  ensureOk(
    await getSupabase().rpc('pay_credit_card', {
      p_id: id,
      p_card_id: payment.cardId,
      p_from_account_id: payment.fromAccountId,
      p_amount_minor: payment.amountMinor,
      p_from_amount_minor: payment.fromAmountMinor,
      p_occurred_on: payment.occurredOn,
      p_notes: payment.notes,
      p_expected_version: expectedVersion,
      p_operation_id: operationId,
    }),
    'Could not record the payment.',
  );
}
