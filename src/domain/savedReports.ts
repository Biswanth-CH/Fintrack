import { axesFor, FIRST_SHAPE, measuresFor, REPORT_TYPES, reshape, type ReportShape } from './customChart';
import { FILTER_KINDS, isRange, settled, withoutStrays, type Condition } from './customQuery';

/** A custom report kept under a name: its type, axes and filters. What it finds is read again each time. */
export interface SavedReport {
  id: string;
  name: string;
  shape: ReportShape;
  conditions: Condition[];
}

export const MAX_REPORT_NAME = 40;
const MAX_REPORTS = 30;
const MAX_CONDITIONS = 30;
const MAX_VALUES = 200;
/** All of a login's settings share one limited place on the server: reports may use a good third of it. */
const MAX_SIZE = 24_000;

const text = (value: unknown, most: number): string => (typeof value === 'string' && value.length <= most ? value : '');
const record = (value: unknown): Record<string, unknown> => (typeof value === 'object' && value !== null ? (value as Record<string, unknown>) : {});

/** Null when any part can't be read: a report with a filter missing would show more than it was made for. */
function readCondition(value: unknown): Condition | null {
  const source = record(value);
  const id = text(source.id, 64);
  const kind = FILTER_KINDS.find((each) => each === source.kind);
  if (!id || !kind) return null;
  const values = Array.isArray(source.values) ? source.values.filter((each): each is string => typeof each === 'string' && each.length > 0 && each.length <= (kind === 'description' ? 140 : 64)).slice(0, MAX_VALUES) : [];
  return { id, kind, values, exact: source.exact === true, from: text(source.from, 32), to: text(source.to, 32) };
}

function readShape(value: unknown): ReportShape {
  const { type, x, y } = record(value);
  const shape: ReportShape = { ...FIRST_SHAPE, type: REPORT_TYPES.find((each) => each === type) ?? FIRST_SHAPE.type };
  shape.x = axesFor(shape.type, true).find((each) => each === x) ?? shape.x;
  shape.y = measuresFor(shape.x).find((each) => each === y) ?? shape.y;
  return reshape(shape, {}, true);
}

export function normalizeSavedReports(value: unknown): SavedReport[] {
  if (!Array.isArray(value)) return [];
  const known = new Set<string>();
  return value.slice(0, MAX_REPORTS).flatMap((item: unknown) => {
    const source = record(item);
    const id = text(source.id, 64);
    const name = text(source.name, 200).trim().slice(0, MAX_REPORT_NAME);
    const conditions = (Array.isArray(source.conditions) ? source.conditions : []).map(readCondition);
    if (!id || !name || known.has(id) || conditions.length > MAX_CONDITIONS || conditions.some((each) => each === null)) return [];
    known.add(id);
    return [{ id, name, shape: readShape(source.shape), conditions: conditions as Condition[] }];
  });
}

/** Adds or replaces one, in its place. Null when there is no room for it. */
export function withSavedReport(reports: readonly SavedReport[], report: SavedReport): SavedReport[] | null {
  const next = reports.some((each) => each.id === report.id) ? reports.map((each) => (each.id === report.id ? report : each)) : [...reports, report];
  const kept = normalizeSavedReports(next);
  return kept.length === next.length && JSON.stringify(kept).length <= MAX_SIZE ? kept : null;
}

/** What there is to choose from now. */
export interface Choices {
  categoryIds: readonly string[];
  accountIds: readonly string[];
  /** None while subcategories are switched off. */
  subcategories: readonly { id: string; categoryId: string }[];
  withSubcategories: boolean;
}

/**
 * A saved report as it can be asked today. `changed`: something it was made of has been deleted or moved
 * since, so what is left would find something else, and its owner looks at it first.
 */
export function restoreReport(report: SavedReport, { categoryIds, accountIds, subcategories, withSubcategories }: Choices): { shape: ReportShape; conditions: Condition[]; changed: boolean } {
  const shape = reshape(report.shape, {}, withSubcategories);
  const there = report.conditions.map((each) => {
    const known = each.kind === 'category' ? categoryIds : each.kind === 'account' ? accountIds : null;
    return known ? { ...each, values: each.values.filter((id) => known.includes(id)) } : isRange(each.kind) ? settled(each) : each;
  });
  const conditions = withoutStrays(there, subcategories);
  return { shape, conditions, changed: JSON.stringify([shape, conditions]) !== JSON.stringify([report.shape, report.conditions]) };
}
