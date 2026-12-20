import type { MinorUnits } from '../../types/money';
import { CloudError } from './cloudErrors';

/**
 * Narrow helpers for reading PostgREST rows without `any`. Rows arrive as JSON; every value is
 * checked before it reaches the app, and money must be an exact safe integer (bigint columns
 * outside ±2^53 are refused rather than silently rounded).
 */

export type Row = Record<string, unknown>;

export function asRow(value: unknown): Row {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) throw new CloudError('The server sent an unexpected response.', 'unknown');
  return value as Row;
}

export function asRows(value: unknown): Row[] {
  if (value === null || value === undefined) return [];
  if (!Array.isArray(value)) throw new CloudError('The server sent an unexpected response.', 'unknown');
  return value.map(asRow);
}

export function str(row: Row, key: string): string {
  const value = row[key];
  if (typeof value !== 'string') throw new CloudError(`The server response is missing “${key}”.`, 'unknown');
  return value;
}

export function strOrNull(row: Row, key: string): string | null {
  const value = row[key];
  return typeof value === 'string' ? value : null;
}

export function bool(row: Row, key: string): boolean {
  return row[key] === true;
}

export function minor(row: Row, key: string): MinorUnits {
  const value = row[key];
  const parsed = typeof value === 'number' ? value : typeof value === 'string' && /^-?\d+$/.test(value) ? Number(value) : Number.NaN;
  if (!Number.isSafeInteger(parsed)) throw new CloudError(`The server sent an invalid amount for “${key}”.`, 'unknown');
  return parsed;
}

export function minorOrNull(row: Row, key: string): MinorUnits | null {
  return row[key] === null || row[key] === undefined ? null : minor(row, key);
}

export function int(row: Row, key: string): number {
  return minor(row, key);
}

/** numeric columns (exchange rates) arrive as JSON numbers or strings; keep them as text. */
export function decimalText(row: Row, key: string): string | null {
  const value = row[key];
  if (typeof value === 'string' && /^\d+(\.\d+)?$/.test(value)) return value;
  if (typeof value === 'number' && Number.isFinite(value) && value > 0) return String(value);
  return null;
}
