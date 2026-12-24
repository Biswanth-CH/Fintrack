import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { ArrowDown, ArrowUp, ChartColumn, ChartPie, ChartSpline, FilterX, Plus, SearchX, Table2, Undo2, X } from 'lucide-react';
import { axesFor, FIRST_SHAPE, measuresFor, reshape, TYPE_NAMES, type ReportRow, type ReportShape, type ReportType } from '../../domain/customChart';
import { buildFilters, COLUMNS, crossesMidnight, FIRST_SORT, isRange, isTurned, newCondition, nextSort, openKinds, settled, stepBetween, undoStep, withCondition, withoutStrays, type Column, type Condition, type FilterKind, type FilterStep, type SearchFilters, type Sort } from '../../domain/customQuery';
import { restoreReport, type SavedReport } from '../../domain/savedReports';
import { PAYMENT_METHODS, paymentLabel, todayKey } from '../../domain/ledger';
import { newId } from '../../lib/ids';
import { errorMessage } from '../../services/cloud/cloudErrors';
import type { SearchPage } from '../../services/cloud/transactionService';
import { reportTransactions, searchTransactions, useFinance } from '../../store/financeStore';
import { useOnlineStatus } from '../../hooks/useOnlineStatus';
import { useSubcategoriesOn } from '../../hooks/useSubcategories';
import { useUiPreferences } from '../../store/uiPreferencesStore';
import type { TransactionListItem } from '../../types/finance';
import { formatDate } from '../../utils/intl';
import { refuse } from '../../utils/shake';
import { EmptyNote } from '../EmptyNote';
import { OpenableTable } from '../OpenableTable';
import { LabelledSwitch } from '../charts/LabelledSwitch';
import { AmountInput } from '../ui/AmountInput';
import { DateField } from '../ui/DateField';
import { MultiSelect, Select, type SelectOption } from '../ui/Select';
import { CardArt } from './CardArt';
import { AXIS_LABEL, CustomChart, MEASURE_LABEL } from './CustomChart';
import { DescriptionFilter } from './DescriptionFilter';
import { formatDay } from './format';
import { InfoNote } from './InfoNote';
import { ReportTotals } from './ReportTotals';
import { SaveReportModal } from './SaveReportModal';
import { rowAmount, rowTitle } from './TransactionRow';

const LABEL: Record<FilterKind | Column, string> = { amount: 'Amount', category: 'Category', subcategory: 'Subcategory', date: 'Date', time: 'Time added', account: 'Account', type: 'Type', method: 'Payment', description: 'Description' };
const TYPES: readonly SelectOption[] = [{ value: 'expense', label: 'Expense' }, { value: 'income', label: 'Income' }, { value: 'transfer', label: 'Transfer' }];
const REPORTS: { value: ReportType; label: ReactNode }[] = [
  { value: 'table', label: <><Table2 size={16} aria-hidden="true" /> Table</> },
  { value: 'bar', label: <><ChartColumn size={16} aria-hidden="true" /> Bar</> },
  { value: 'line', label: <><ChartSpline size={16} aria-hidden="true" /> Line</> },
  { value: 'pie', label: <><ChartPie size={16} aria-hidden="true" /> Pie</> },
];

interface Asked {
  filters: SearchFilters;
  shape: ReportShape;
  /** All of it as it was fetched, to tell when something has changed since. */
  text: string;
  revision: number;
}
type Report = Asked & ({ rows: ReportRow[]; table: null } | { rows: null; table: SearchPage & { sort: Sort } });
/** Everything cleared at once, or one filter added or removed. */
type Step = FilterStep | { cleared: { conditions: Condition[]; report: Report | null; openId: string | null } };
const MOST_STEPS = 20;
/** Typing an amount or ticking several boxes is one change. */
const SETTLE_MS = 500;
/** Kept while the app is open, so coming back from a transaction finds everything as it was. */
let kept: { userId: string | null; shape: ReportShape; conditions: Condition[]; report: Report | null; openId: string | null; steps: Step[]; held: string | null } = { userId: null, shape: FIRST_SHAPE, conditions: [], report: null, openId: null, steps: [], held: null };

function cell(column: Column, item: TransactionListItem): string {
  switch (column) {
    case 'date':
      return formatDay(item.occurredOn, todayKey());
    case 'time':
      return formatDate(new Date(item.createdAt), { hour: 'numeric', minute: '2-digit' });
    case 'description':
      return rowTitle(item);
    case 'amount':
      return rowAmount(item).text;
    case 'category':
      return item.categoryName ?? '';
    case 'subcategory':
      return item.subcategoryName ?? '';
    case 'account':
      return [item.primary?.accountName, item.counter?.accountName].filter(Boolean).join(' → ');
    case 'type':
      return TYPE_NAMES[item.kind];
    case 'method':
      return item.paymentMethod ? paymentLabel(item.paymentMethod) : '';
  }
}

/**
 * Any transactions as a table or a chart: first the type, then what that type needs, then conditions added
 * one at a time. It loads by itself, a moment after the last change. Saved under a name, one tap sets it all up again.
 */
export function CustomReport({ onOpen }: { onOpen: (id: string) => void }) {
  const userId = useFinance((s) => s.userId);
  const revision = useFinance((s) => s.revision);
  const base = useFinance((s) => s.profile?.baseCurrency ?? 'INR');
  const categories = useFinance((s) => s.categories);
  const accounts = useFinance((s) => s.accounts);
  const allSubcategories = useFinance((s) => s.subcategories);
  const withSubcategories = useSubcategoriesOn();
  const subcategories = withSubcategories ? allSubcategories : [];
  if (kept.userId !== userId) kept = { userId, shape: FIRST_SHAPE, conditions: [], report: null, openId: null, steps: [], held: null };
  const [shape, setShape] = useState(() => reshape(kept.shape, {}, withSubcategories));
  const [conditions, setConditions] = useState(() => withoutStrays(kept.conditions, subcategories));
  const [report, setReport] = useState(kept.report);
  const saved = useUiPreferences((p) => p.savedReports);
  /** The saved report on screen, possibly changed since. */
  const [openId, setOpenId] = useState(kept.openId);
  const [steps, setSteps] = useState(kept.steps);
  const open = saved.find((each) => each.id === openId) ?? null;
  /** What must not load by itself: just cleared, or a saved filter that lost a part. The next change does load. */
  const [held, setHeld] = useState(kept.held);
  /** Asks again, for the same filters. */
  const [round, setRound] = useState(0);
  const online = useOnlineStatus();
  const [saving, setSaving] = useState(false);
  const chips = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const [row, chip] = [chips.current, chips.current?.querySelector<HTMLElement>('.is-selected')];
    if (!row || !chip) return;
    const [outer, inner] = [row.getBoundingClientRect(), chip.getBoundingClientRect()];
    if (inner.right > outer.right || inner.left < outer.left) row.scrollLeft += inner.left - outer.left - (outer.width - inner.width) / 2;
  }, [openId, saved]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [incomplete, setIncomplete] = useState<readonly string[]>([]);
  /** Only the newest question may answer. */
  const turn = useRef(0);
  const titleId = useId();
  kept = { userId, shape, conditions, report, openId, steps, held };

  const read = async (question: Omit<Asked, 'revision'>, sort: Sort = FIRST_SORT, before: TransactionListItem[] = []) => {
    const mine = ++turn.current;
    setBusy(true);
    setError(null);
    try {
      const asked = { filters: question.filters, shape: question.shape, text: question.text, revision };
      if (asked.shape.type !== 'table') {
        const rows = await reportTransactions(asked.filters, asked.shape.x);
        if (mine === turn.current) setReport({ ...asked, rows, table: null });
        return;
      }
      const { total, items, sums } = await searchTransactions(asked.filters, sort, before.length);
      if (mine !== turn.current) return;
      const known = new Set(before.map((item) => item.id));
      setReport({ ...asked, rows: null, table: { sort, total, sums, items: [...before, ...items.filter((item) => !known.has(item.id))] } });
    } catch (cause) {
      if (mine === turn.current) setError(errorMessage(cause));
    } finally {
      if (mine === turn.current) setBusy(false);
    }
  };
  useEffect(() => () => void (turn.current += 1), []);

  const show = (next: Condition[]) => {
    setConditions(next);
    setIncomplete([]);
    setError(null);
  };
  const remember = (step: Step) => setSteps((before) => [...before, step].slice(-MOST_STEPS));
  const change = (list: Condition[]) => {
    const next = withoutStrays(list, subcategories);
    const step = stepBetween(conditions, next);
    if (step) remember(step);
    show(next);
  };
  const stopReading = () => {
    turn.current += 1; // what is still on its way belongs to the report before
    setBusy(false);
  };
  /** Only what is on screen. A saved report stays as it was saved, and is no longer the one being edited. */
  const clear = () => {
    remember({ cleared: { conditions, report, openId } });
    stopReading();
    setHeld(textOf(shape, []));
    show([]);
    setReport(null);
    setOpenId(null);
  };
  const undo = () => {
    const step = steps[steps.length - 1];
    if (!step) return;
    setSteps(steps.slice(0, -1));
    if (!('cleared' in step)) return show(withoutStrays(undoStep(conditions, step), subcategories));
    stopReading();
    show(withoutStrays(step.cleared.conditions, subcategories));
    setReport(step.cleared.report);
    setOpenId(step.cleared.openId);
  };
  const edit = (id: string, patch: Partial<Condition>) => change(conditions.map((each) => (each.id === id ? settled({ ...each, ...patch }) : each)));
  const textOf = (asked: ReportShape, list: readonly Condition[]) => JSON.stringify([asked.type === 'table' ? 'table' : asked, list]);
  const text = textOf(shape, conditions);
  /** A filter that has nothing in it yet waits, and the others go ahead. */
  const readyOf = (list: readonly Condition[]) => list.filter((each) => buildFilters([each], base).ok);
  const ready = readyOf(conditions);
  const question = textOf(shape, ready);
  const turned = conditions.some((each) => isTurned(each, base));
  // Every transaction there is, is only for a chart or a saved filter that asks for it.
  const wanted = question !== held && (ready.length > 0 || shape.type !== 'table' || openId !== null);
  useEffect(() => {
    if (turned) return undefined; // what is on screen stays until that is corrected
    stopReading();
    if (!wanted) {
      setReport(null);
      return undefined;
    }
    // The same question again only after something was added, changed or deleted.
    if (report?.text === question && (report.revision === revision || !online)) return undefined;
    setBusy(true);
    const timer = window.setTimeout(() => {
      const result = buildFilters(ready, base);
      if (result.ok) void read({ filters: result.filters, shape, text: question }, report?.table?.sort);
    }, SETTLE_MS);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [question, turned, wanted, round, online, revision]);
  /** The filters, or null after pointing out the ones that aren't right. */
  const built = (list: readonly Condition[]): SearchFilters | null => {
    const result = buildFilters(list, base);
    if (result.ok) return result.filters;
    setIncomplete(result.incomplete);
    setError(refuse(list.some((each) => isTurned(each, base)) ? 'Correct the marked filters.' : 'Fill in or remove the marked filters.'));
    return null;
  };
  const again = () => {
    setHeld(null);
    setError(null);
    setRound((n) => n + 1);
  };
  const setUp = (nextShape: ReportShape, next: Condition[], id: string | null) => {
    setShape(nextShape);
    show(next);
    setSteps([]);
    setOpenId(id);
    setHeld(null);
  };
  const openSaved = (one: SavedReport) => {
    const now = restoreReport(one, { categoryIds: categories.filter((each) => each.archivedAt === null).map((each) => each.id), accountIds: accounts.map((each) => each.id), subcategories, withSubcategories });
    setUp(now.shape, now.conditions, one.id);
    // Something in it is gone. Without it the report would find something else, so it waits for a look.
    if (!now.changed) return;
    setHeld(textOf(now.shape, readyOf(now.conditions)));
    setError(refuse('Part of this filter was deleted or moved.'));
  };
  const unsaved = open !== null && textOf(open.shape, open.conditions) !== text;

  const chosen = new Set(conditions.filter((each) => each.kind === 'category').flatMap((each) => each.values));
  const openSubcategories = subcategories.filter((each) => chosen.has(each.categoryId));
  const kinds = openKinds(conditions, openSubcategories.length > 0);
  const choices = (kind: FilterKind): readonly SelectOption[] => {
    switch (kind) {
      case 'category':
        return [...categories].sort((a, b) => Number(a.archivedAt !== null) - Number(b.archivedAt !== null)).map((each) => ({ value: each.id, label: each.name, hint: each.archivedAt ? 'deleted' : each.kind }));
      case 'subcategory':
        return openSubcategories.map((each) => ({ value: each.id, label: each.name, hint: chosen.size > 1 ? categories.find((category) => category.id === each.categoryId)?.name : undefined }));
      case 'account':
        return accounts.map((each) => ({ value: each.id, label: each.name }));
      case 'type':
        return TYPES;
      default:
        return PAYMENT_METHODS;
    }
  };
  const control = (condition: Condition) => {
    const { id, kind } = condition;
    const invalid = incomplete.includes(id) || isTurned(condition, base);
    const label = LABEL[kind];
    if (kind === 'description') return <DescriptionFilter values={condition.values} onChange={(values) => edit(id, { values })} invalid={invalid} />;
    if (!isRange(kind)) return <MultiSelect ariaLabel={label} values={condition.values} options={choices(kind)} onChange={(values) => edit(id, { values })} invalid={invalid} testId={`custom-${kind}`} />;
    return (
      <div className={condition.exact ? undefined : 'field-pair custom-filter__range'}>
        {(condition.exact ? (['from'] as const) : (['from', 'to'] as const)).map((end) => {
          const name = condition.exact ? label : `${label} ${end}`;
          if (kind === 'date') return <DateField key={end} ariaLabel={name} optional min={end === 'to' ? condition.from || undefined : undefined} max={end === 'from' && !condition.from && !condition.exact ? condition.to || undefined : undefined} value={condition[end]} onChange={(value) => edit(id, { [end]: value })} invalid={invalid} testId={`custom-date-${end}`} />;
          if (kind === 'time') return <input key={end} type="time" className="field__input" aria-label={name} aria-invalid={invalid || undefined} value={condition[end]} onChange={(event) => edit(id, { [end]: event.target.value })} data-testid={`custom-time-${end}`} />;
          return <AmountInput key={end} className="field__input" aria-label={name} aria-invalid={invalid || undefined} placeholder={condition.exact ? 'Amount' : end === 'from' ? 'Min' : 'Max'} value={condition[end]} onValue={(value) => edit(id, { [end]: value })} data-testid={`custom-amount-${end}`} />;
        })}
      </div>
    );
  };

  const pick = (change: Partial<ReportShape>) => {
    setShape(reshape(shape, change, withSubcategories));
    setError(null);
  };
  const axis = (label: string, control: ReactNode) => (
    <div className="field">
      <span className="field__label" aria-hidden="true">
        {label}
      </span>
      {control}
    </div>
  );
  const [xLabel, yLabel] = shape.type === 'pie' ? ['Split by', 'Show'] : ['X axis', 'Y axis'];
  const table = report?.table;
  const columns = COLUMNS.filter((column) => column !== 'subcategory' || withSubcategories);
  return (
    <section className="card card--folder" aria-labelledby={titleId} data-testid="custom-report">
      <CardArt kind="folder" />
      <div className="custom-report__head">
        <h2 className="card__title" id={titleId}>
          Custom report
        </h2>
        <span>
          <button type="button" className="link-button" onClick={() => built(conditions) && setSaving(true)} aria-label={open ? `${unsaved ? 'Save changes to' : 'Edit'} ${open.name}` : 'Save filter'} data-testid="report-save">
            {open && !unsaved ? 'Edit' : 'Save filter'}
          </button>
          {!(open && !unsaved) && <InfoNote label="About saved filters" info="Save multiple filters and reuse them anytime" testId="save-info" />}
        </span>
      </div>
      {saved.length > 0 && (
        <div ref={chips} className="chips chips--scroll custom-report__saved" role="group" aria-label="Saved filters" data-gesture="">
          {open && (
            <button type="button" className="chip" onClick={() => setUp(FIRST_SHAPE, [], null)} data-testid="report-new">
              <Plus size={16} aria-hidden="true" /> New
            </button>
          )}
          {saved.map((each) => (
            <button key={each.id} type="button" className={`chip${each.id === openId ? ' is-selected' : ''}`} aria-pressed={each.id === openId} onClick={() => openSaved(each)} data-testid="saved-report">
              {each.name}
            </button>
          ))}
        </div>
      )}
      <SaveReportModal isOpen={saving} onClose={() => setSaving(false)} setup={{ shape, conditions }} current={open} onSaved={setOpenId} />
      <LabelledSwitch caption="View" className="custom-report__types" label="Report type" testPrefix="report-" value={shape.type} onChange={(type) => pick({ type })} options={REPORTS} />
      {shape.type !== 'table' && (
        <div className="field-pair custom-filter__range custom-report__axes">
          {axis(xLabel!, <Select ariaLabel={xLabel} value={shape.x} options={axesFor(shape.type, withSubcategories).map((value) => ({ value, label: AXIS_LABEL[value] }))} onChange={(x) => pick({ x })} testId="report-x" />)}
          {axis(yLabel!, <Select ariaLabel={yLabel} value={shape.y} options={measuresFor(shape.x).map((value) => ({ value, label: MEASURE_LABEL[value] }))} onChange={(y) => pick({ y })} testId="report-y" />)}
        </div>
      )}
      {conditions.length > 0 && (
        <ul className="custom-filters">
          {conditions.map((condition, index) => {
            const or = conditions[index - 1]?.kind === condition.kind;
            return (
              <li key={condition.id} className="custom-filter" data-testid="custom-filter">
                <div className="custom-filter__head">
                  <span className="field__label">{or ? 'or' : LABEL[condition.kind]}</span>
                  {isRange(condition.kind) && (
                    <button type="button" className="link-button custom-filter__mode" onClick={() => edit(condition.id, { exact: !condition.exact })} aria-label={`${LABEL[condition.kind]}: use ${condition.exact ? 'a range' : 'one exact value'}`} data-testid="filter-mode">
                      {condition.exact ? 'Use a range' : condition.kind === 'date' ? 'Single day' : 'Exact value'}
                    </button>
                  )}
                </div>
                <div className="custom-filter__line">
                  {control(condition)}
                  <button type="button" className="icon-button" onClick={() => change(conditions.filter((each) => each.id !== condition.id))} aria-label={`Remove ${LABEL[condition.kind].toLowerCase()} filter`} data-testid="remove-filter">
                    <X size={18} aria-hidden="true" />
                  </button>
                </div>
                {isTurned(condition, base) && (
                  <p className="field__error" role="alert">
                    Max can’t be less than min
                  </p>
                )}
                {crossesMidnight(condition) && <p className="field__hint">Past midnight, into the next morning</p>}
              </li>
            );
          })}
        </ul>
      )}
      <div className="custom-table__actions">
        <Select
          compact
          value=""
          placeholder="Add filter"
          icon={<Plus size={16} aria-hidden="true" />}
          options={kinds.map((kind) => ({ value: kind, label: LABEL[kind] }))}
          onChange={(kind) => change(withCondition(conditions, newCondition(newId(), kind as FilterKind)))}
          testId="add-filter"
        />
        <div className="custom-report__tools">
          {steps.length > 0 && (
            <button type="button" className="link-button" onClick={undo} aria-label="Undo the last filter change" data-testid="undo-filter">
              <Undo2 size={16} aria-hidden="true" /> Undo
            </button>
          )}
          {(conditions.length > 0 || report) && (
            <button type="button" className="link-button" onClick={clear} aria-label="Clear all filters and results" data-testid="clear-filters">
              <FilterX size={16} aria-hidden="true" /> Clear
            </button>
          )}
        </div>
      </div>
      {error && (
        <p className="inline-alert" role="alert">
          {error}{' '}
          {incomplete.length === 0 && (
            <button type="button" className="link-button" onClick={again} data-testid="report-again">
              {held === question ? 'Show anyway' : 'Try again'}
            </button>
          )}
        </p>
      )}
      {busy && !report && (
        <p className="page-subtitle custom-report__status" role="status">
          Loading…
        </p>
      )}
      {table && <ReportTotals count={table.total} sums={table.sums} />}
      {report?.rows && (
        <div className="custom-report__chart" aria-busy={busy} data-testid="custom-chart">
          <CustomChart key={report.text} rows={report.rows} shape={report.shape} filters={report.filters} />
        </div>
      )}
      {report && table && (
        <div className="custom-table" aria-busy={busy}>
          {table.items.length === 0 ? (
            <EmptyNote icon={SearchX} text="Nothing matches these filters" />
          ) : (
            <OpenableTable className="custom-table__scroll" label="Transactions" opens>
              <table>
                <thead>
                  <tr>
                    {columns.map((column) => {
                      const sorted = table.sort.column === column;
                      const Arrow = table.sort.descending ? ArrowDown : ArrowUp;
                      return (
                        <th key={column} scope="col" className={column === 'amount' ? 'is-number' : undefined} aria-sort={sorted ? (table.sort.descending ? 'descending' : 'ascending') : undefined}>
                          <button type="button" onClick={() => void read(report, nextSort(table.sort, column))} data-testid={`sort-${column}`}>
                            {LABEL[column]}
                            <Arrow size={14} aria-hidden="true" className={sorted ? undefined : 'is-idle'} />
                          </button>
                        </th>
                      );
                    })}
                  </tr>
                </thead>
                <tbody>
                  {table.items.map((item) => (
                    <tr key={item.id} className="is-openable" onClick={() => onOpen(item.id)} data-testid="custom-row">
                      {columns.map((column) => (
                        <td key={column} className={column === 'amount' ? `is-number amount--${rowAmount(item).tone}` : undefined}>
                          {column === 'description' ? (
                            // For the keyboard: its press reaches the row like a tap anywhere on it.
                            <button type="button" className="custom-table__open">
                              {cell(column, item)}
                            </button>
                          ) : (
                            cell(column, item)
                          )}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </OpenableTable>
          )}
          {table.items.length < table.total && (
            <button type="button" className="button button--ghost button--block" onClick={() => void read(report, table.sort, table.items)} disabled={busy} data-testid="custom-more">
              Show more
            </button>
          )}
        </div>
      )}
    </section>
  );
}
