import { useEffect, useLayoutEffect, useMemo, useRef, useState, type MouseEvent, type ReactNode } from 'react';
import { topSlices, type BreakdownItem } from '../../domain/analytics';
import { buildChart, canOpen, type GroupAxis, type Measure, type ReportRow } from '../../domain/customChart';
import type { SearchFilters } from '../../domain/customQuery';
import { formatPercent } from '../../domain/plans';
import { withPercent, type ChartKind } from '../../domain/uiPreferences';
import { useCloudQuery } from '../../hooks/useCloudQuery';
import { useSubcategoriesOn } from '../../hooks/useSubcategories';
import { reportTransactions, useFinance } from '../../store/financeStore';
import { updateUiPreferences, useUiPreferences } from '../../store/uiPreferencesStore';
import { cachedQuery, peekQuery } from '../../store/history';
import { firstDayOfWeek } from '../../utils/calendar';
import { glideHeight, lookNow, turnFrom, type Before, type Spot } from '../../utils/turn';
import { datesOf } from '../finance/CardDates';
import { LabelledSwitch } from './LabelledSwitch';
import { CategoryPlot } from './CategoryPlot';
import { ChartFrame, OptionsMode, TableMode } from './ChartFrame';
import { ChartKindButtons } from './ChartKindSwitch';
import { FigureMode } from './FigureSwitch';
import { COUNT_SCALE, moneyScale } from './scale';

/** The second tap of a double tap would land on what the first one opened. */
const DOUBLE_TAP_MS = 400;
/** More bars than this are added up as "Other". The table has them all. */
export const MOST_BARS = 30;

export type Side = Exclude<Measure, 'both'>;
type Split = 'category' | 'subcategory' | 'description' | 'account';
const SPLIT_NAME: Record<Split, string> = { category: 'Category', subcategory: 'Subcategory', description: 'Description', account: 'Account' };
const SIDE_NAME: Record<Side, string> = { expense: 'Expense', income: 'Income', count: 'Transactions' };

/** What is inside one bar, point or slice: which transactions, and by what they can be looked at. */
export interface Level {
  label: string;
  filters: SearchFilters;
  splits: readonly Split[];
  /** Expense and income where the bar was made of both. */
  sides: readonly Side[];
  /** Its share of what it was opened from. */
  share?: number;
  whole?: string;
}
/** What is asked for one level and split. Descriptions come with their subcategories, so one question answers both. */
function insideQuery({ filters, splits }: Level, chosen: Split | null) {
  const divided = splits.includes('subcategory');
  const asked = divided ? 'description' : (chosen ?? splits[0]!);
  const load = async () => {
    try {
      return { rows: await reportTransactions(filters, asked), described: true };
    } catch (cause) {
      // Before the Phase 17 migration: by subcategory only.
      if (!divided) throw cause;
      return { rows: (await reportTransactions(filters, 'subcategory')).map((row) => ({ ...row, subcategoryId: row.key, subcategoryName: row.label })), described: false };
    }
  };
  return { key: `inside|${asked}|${divided}|${JSON.stringify(filters)}`, load, asked, divided };
}
/** A detail opens with its figures in it. On a slow connection it opens after this long, and says it is loading. */
const LONGEST_WAIT_MS = 500;

/** Cards whose switches show, while the app is open: choosing another period may make the chart anew. */
const withOptions = new Set<string>();

export type OpenLevel = (level: Level, kind: ChartKind) => void;

/** One bar of a chart by category, account or the like. */
export function useGroupLevel(): (axis: GroupAxis, item: BreakdownItem, filters: SearchFilters, side: Side, whole: string) => Level {
  const on = useSubcategoriesOn();
  const subcategories = useFinance((s) => s.subcategories);
  return (axis, item, filters, side, whole) => ({
    label: item.label,
    filters: { ...filters, [axis]: [item.key] },
    splits: axis === 'category' ? (on && subcategories.some((each) => each.categoryId === item.key) ? ['subcategory', 'description'] : ['description']) : axis === 'subcategory' ? ['description'] : axis === 'description' ? ['category', 'account'] : ['category', 'description'],
    sides: [side],
    share: item.shareBasisPoints,
    whole,
  });
}

/**
 * A chart whose bars, points or slices open. Tapping one replaces the chart, in the same place, with what
 * is inside it, and so on further in. The arrow before the title goes back one step.
 */
export function ChartStack({ id, title, children }: { /** Its card, which remembers amounts or percentages. */ id: string; title: string; children: (open: OpenLevel) => ReactNode }) {
  const percent = useUiPreferences((p) => p.percentCharts.includes(id));
  const figures = useMemo(() => ({ percent, setPercent: (on: boolean) => updateUiPreferences((p) => withPercent(p, id, on)) }), [percent, id]);
  const [levels, setLevels] = useState<{ level: Level; kind: ChartKind }[]>([]);
  const [options, setOptions] = useState(() => withOptions.has(id));
  /** For the first chart and each one opened from it: whether its table shows. */
  const [tables, setTables] = useState([false]);
  const [back, setBack] = useState(false);
  const stack = useRef<HTMLDivElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const turnedAt = useRef<number | null>(null);
  /** Where each open level was tapped, within the card. */
  const spots = useRef<Spot[]>([]);
  const tapped = useRef<Spot>({ x: 0, y: 0 });
  const change = useRef<{ before: Before; spot: Spot | null; back: boolean } | null>(null);
  /** Counts what was asked to open or go back: an answer that comes after another tap is too late. */
  const asked = useRef(0);
  useEffect(
    () => () => {
      asked.current = -1;
    },
    [],
  );
  const turn = (next: typeof levels) => {
    asked.current += 1;
    const goingBack = next.length < levels.length;
    const spot = goingBack ? (spots.current.pop() ?? tapped.current) : tapped.current;
    if (!goingBack) spots.current.push(spot);
    const before = lookNow(stack.current, box.current);
    change.current = before && { before, spot, back: goingBack };
    turnedAt.current = performance.now();
    setBack(goingBack);
    setLevels(next);
    setTables((before) => (next.length < before.length ? before.slice(0, next.length + 1) : [...before, before[before.length - 1] ?? false]));
  };
  const open: OpenLevel = (level, kind) => {
    const next = [...levels, { level, kind }];
    const { key, load } = insideQuery(level, null);
    if (peekQuery(key) !== undefined) return turn(next);
    const turnNumber = (asked.current += 1);
    // An error is shown by the detail itself.
    const answer = cachedQuery(key, load).catch(() => undefined);
    void Promise.race([answer, new Promise((resolve) => window.setTimeout(resolve, LONGEST_WAIT_MS))]).then(() => asked.current === turnNumber && turn(next));
  };
  // What was tapped is gone: the keyboard goes on from the new chart.
  useEffect(() => {
    if (turnedAt.current !== null) box.current?.focus({ preventScroll: true });
  }, [levels]);
  const onTap = (event: MouseEvent) => {
    const at = stack.current?.getBoundingClientRect();
    const target = event.target instanceof Element ? event.target.getBoundingClientRect() : null;
    // A key press has no place of its own: the middle of what it pressed.
    const [x, y] = event.detail > 0 || !target ? [event.clientX, event.clientY] : [target.left + target.width / 2, target.top + target.height / 2];
    if (at) tapped.current = { x: x - at.left, y: y - at.top };
    if (turnedAt.current !== null && event.detail > 0 && performance.now() - turnedAt.current < DOUBLE_TAP_MS) event.stopPropagation();
  };
  const top = levels[levels.length - 1];
  const table = tables[levels.length] ?? false;
  const mode = useMemo(
    (): [boolean, (on: boolean) => void] => [
      table,
      (on) => {
        const before = lookNow(stack.current);
        change.current = before && { before, spot: null, back: false };
        setTables((all) => [...all.slice(0, -1), on]);
      },
    ],
    [table],
  );
  const optionsMode = useMemo(
    (): [boolean, (on: boolean) => void] => [
      options,
      (on) => {
        const before = lookNow(stack.current);
        change.current = before && { before, spot: null, back: false };
        if (on) withOptions.add(id);
        else withOptions.delete(id);
        setOptions(on);
      },
    ],
    [options, id],
  );
  useLayoutEffect(() => {
    const now = change.current;
    change.current = null;
    if (!now || !stack.current || !box.current) return;
    if (now.spot) turnFrom(stack.current, box.current, now.before, now.spot, now.back);
    else glideHeight(stack.current, now.before);
  }, [levels, table, options]);
  return (
    <FigureMode.Provider value={figures}>
      <TableMode.Provider value={mode}>
        <OptionsMode.Provider value={optionsMode}>
          <div ref={stack} className="chart-stack">
            <div key={levels.length} ref={box} tabIndex={-1} className={`chart-turn${back ? ' chart-turn--back' : ''}`} onClickCapture={onTap}>
              {top ? <Inside level={top.level} kind={top.kind} from={levels[levels.length - 2]?.level.label ?? title} onBack={() => turn(levels.slice(0, -1))} onOpen={open} /> : children(open)}
            </div>
          </div>
        </OptionsMode.Provider>
      </TableMode.Provider>
    </FigureMode.Provider>
  );
}

/** What a level holds, split one way at a time. What belongs to none is a bar of its own, so it adds up. */
function Inside({ level, kind: first, from, onBack, onOpen }: { level: Level; kind: ChartKind; from: string; onBack: () => void; onOpen: OpenLevel }) {
  const { label, filters, splits, sides, share, whole } = level;
  const [kind, setKind] = useState(first);
  const [chosen, setChosen] = useState<Split | null>(null);
  const [side, setSide] = useState<Side>(sides[0]!);
  const base = useFinance((s) => s.profile?.baseCurrency ?? 'INR');
  const quotes = useFinance((s) => s.rates.quotes);
  const levelOf = useGroupLevel();
  const { key, load, asked, divided } = insideQuery(level, chosen);
  const { data, error } = useCloudQuery(key, load);
  // The other split is there before it is asked for.
  useEffect(() => {
    if (divided) return;
    for (const split of splits) {
      const other = insideQuery(level, split);
      if (peekQuery(other.key) === undefined) void cachedQuery(other.key, other.load).catch(() => undefined);
    }
  }, [level, splits, divided]);
  const rows = data?.rows;
  const add = useMemo(
    () => (list: readonly ReportRow[], x: Split) => {
      const chart = buildChart(list, { type: 'bar', x, y: side }, base, quotes, firstDayOfWeek());
      return chart.ok ? (chart.items ?? []) : [];
    },
    [side, base, quotes],
  );
  const described = data?.described ?? true;
  /** Only where there are both. With one of them there is nothing to choose, and it shows by itself. */
  const withSubcategories = rows?.some((row) => row.subcategoryId) ?? false;
  const choosable = divided ? described && withSubcategories && (rows?.some((row) => row.key) ?? false) : splits.length > 1;
  const by: Split = !divided ? asked : !described ? 'subcategory' : ((choosable && chosen) || (withSubcategories ? 'subcategory' : 'description'));
  const shown = useMemo(() => add(by === 'subcategory' ? (rows ?? []).map((row) => ({ ...row, key: row.subcategoryId ?? null, label: row.subcategoryName ?? null })) : (rows ?? []), by), [add, rows, by]);
  /** The table: by subcategory, each with its descriptions. Otherwise the same as the chart. */
  const paired = by === 'subcategory' && described;
  const lines = useMemo(() => {
    if (!paired) return shown.map((item) => ({ ...item, of: item, names: [item.label] }));
    const both = (row: ReportRow) => JSON.stringify([row.subcategoryId, row.key]);
    const names = new Map((rows ?? []).map((row) => [both(row), [row.subcategoryName ?? 'No subcategory', row.label ?? 'No description']]));
    const parents = new Map((rows ?? []).map((row) => [both(row), shown.find((item) => item.key === row.subcategoryId)]));
    return add((rows ?? []).map((row) => ({ ...row, key: both(row) })), 'description').map((item) => ({ ...item, of: parents.get(item.key), names: names.get(item.key) ?? [] }));
  }, [add, rows, shown, paired]);
  const columns = paired ? ['Subcategory', 'Description'] : [SPLIT_NAME[by]];
  const openItem = by === 'description' ? undefined : (item: BreakdownItem) => onOpen(levelOf(by, item, filters, side, label), kind);
  const scale = side === 'count' ? COUNT_SCALE : moneyScale(base);
  const total = scale.full(shown.reduce((sum, item) => sum + item.totalMinor, 0));
  return (
    <div data-testid="inside-chart">
      <ChartFrame
        title={label}
        dates={datesOf(filters)}
        back={{ label: `Back to ${from}`, onPress: onBack }}
        note={
          data && (
            <p className="chart__readout" data-testid="inside-total">
              <strong>{total}</strong>
              {share !== undefined ? `, ${formatPercent(share)} of ${whole}` : side === 'expense' ? ' spent' : side === 'income' ? ' income' : ' transactions'}
            </p>
          )
        }
        unit={data ? scale.unit : undefined}
        hasData={!data || shown.length > 0}
        emptyText={side === 'income' ? 'No income here' : side === 'expense' ? 'No expense here' : 'Nothing here'}
        columns={[...columns, side === 'count' ? 'Transactions' : 'Amount', 'Share']}
        textColumns={columns.length}
        rows={lines.map((line) => ({ key: line.key, open: openItem && line.of && canOpen(line.of.key) ? () => openItem(line.of!) : undefined, cells: [...line.names, scale.full(line.totalMinor), formatPercent(line.shareBasisPoints)] }))}
        corner={<ChartKindButtons value={kind} kinds={['bar', 'line', 'pie']} onChange={setKind} />}
        lead={choosable && <LabelledSwitch caption="Split by" className="chart-switch chart-switch--wide" label="Split by" testPrefix="inside-" value={by} onChange={setChosen} options={splits.map((value) => ({ value, label: SPLIT_NAME[value] }))} />}
        asideAlways={sides.length > 1}
        aside={sides.length > 1 && <LabelledSwitch caption="Type" className="chart-switch chart-switch--wide" label="Expense or income" testPrefix="side-" value={side} onChange={setSide} options={sides.map((value) => ({ value, label: SIDE_NAME[value] }))} />}
      >
        {data ? (
          <CategoryPlot
            key={`${by}|${side}`}
            kind={kind}
            title={`${label} by ${SPLIT_NAME[by].toLowerCase()}`}
            items={topSlices(shown, MOST_BARS)}
            scale={scale}
            tone={side === 'count' ? 'plain' : side}
            whole={label}
            icons={by === 'category'}
            onOpen={openItem}
          />
        ) : (
          <p className="page-subtitle chart-inside__wait" role="status">
            {error ?? 'Loading…'}
          </p>
        )}
      </ChartFrame>
    </div>
  );
}
