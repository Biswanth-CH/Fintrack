import { createContext, useContext, useId, useState, type ReactNode } from 'react';
import { ChartColumn, ChartNoAxesCombined, ChevronLeft, SlidersHorizontal, Table2 } from 'lucide-react';
import { EmptyNote } from '../EmptyNote';
import { DatedTitle, type Dates } from '../finance/CardDates';
import { OpenableTable } from '../OpenableTable';
import { LabelledSwitch } from './LabelledSwitch';
import { FigureSwitch } from './FigureSwitch';

/** Whether the table shows, where charts open into each other: what opens from a table is a table, and going back finds it again. */
export const TableMode = createContext<[boolean, (on: boolean) => void] | null>(null);

/** Whether a chart's switches show. They stay away until asked for. */
export const OptionsMode = createContext<[boolean, (on: boolean) => void] | null>(null);

interface ChartFrameProps {
  title: string;
  /** Below the switches of how it is drawn, and hidden with them: what is shown. */
  aside?: ReactNode;
  /** The days it is of, behind a small button after the title. */
  dates?: Dates;
  /** Right below the title, always there: the period switch, or what a detail is split by. */
  lead?: ReactNode;
  /** Between amount or percentage and chart or table, all on one line: how the chart is drawn. */
  corner?: ReactNode;
  /** It chooses what is shown, not how (e.g. the period), so it stays with the table and when there is nothing to show. */
  asideAlways?: boolean;
  hasData: boolean;
  emptyText: string;
  columns: string[];
  /** `open`: the row is tapped, for what is inside it. */
  rows: { key: string; cells: string[]; open?: () => void }[];
  /** Goes back to the chart this one was opened from. */
  back?: { label: string; onPress: () => void };
  /** Above the chart and the table: what it all adds up to. */
  note?: ReactNode;
  /** The sign for its amounts: the marks can show them or percentages. The table has both. */
  unit?: string;
  /** How many of the first columns are words. */
  textColumns?: number;
  children: ReactNode;
}

/** Title, switches behind one button, and empty state shared by every chart. The table holds each exact value. */
export function ChartFrame({ title, dates, lead, aside, corner, asideAlways = false, hasData, emptyText, columns, rows, back, note, unit, textColumns = 1, children }: ChartFrameProps) {
  const own = useState(false);
  const [showTable, setShowTable] = useContext(TableMode) ?? own;
  const ownOptions = useState(false);
  const [showOptions, setShowOptions] = useContext(OptionsMode) ?? ownOptions;
  const optionsId = useId();
  /** What chooses the data stays with the table, and when there is nothing to show. */
  const choices = (asideAlways || (hasData && !showTable)) && aside;
  return (
    <figure className="chart" aria-label={title}>
      <figcaption className="chart__head">
        {back && (
          <button type="button" className="icon-button chart__back" onClick={back.onPress} aria-label={back.label} title={back.label} data-testid="chart-back">
            <ChevronLeft size={20} aria-hidden="true" />
          </button>
        )}
        <span className="chart__title">
          <DatedTitle title={title} dates={dates} />
        </span>
        {(hasData || choices) && (
          <button type="button" className="icon-button chart__options-button" aria-expanded={showOptions} aria-controls={showOptions ? optionsId : undefined} aria-label={`Options for ${title}`} title="Options" onMouseDown={(event) => event.preventDefault()} onClick={() => setShowOptions(!showOptions)} data-testid="chart-options">
            <SlidersHorizontal size={18} aria-hidden="true" />
          </button>
        )}
      </figcaption>
      {lead}
      {showOptions && (hasData || choices) && (
        <div id={optionsId} className="chart__options">
          {hasData && (
            // A press here leaves the bar picked.
            <span className="chart__corner" onMouseDown={(event) => event.preventDefault()}>
              {/* The table has both figures and nothing to draw. Their room is kept, so the last switch stays under the finger. */}
              <span className="chart__drawn" hidden={showTable}>
                {unit && <FigureSwitch unit={unit} />}
                {corner}
              </span>
              <LabelledSwitch
                caption="View"
                className="segmented--compact chart-switch"
                label="Chart or table"
                testPrefix="view-"
                value={showTable ? 'table' : 'chart'}
                onChange={(next) => setShowTable(next === 'table')}
                options={[
                  { value: 'chart', label: <><ChartNoAxesCombined size={15} aria-hidden="true" /> <span className="visually-hidden">Chart</span></> },
                  { value: 'table', label: <><Table2 size={15} aria-hidden="true" /> <span className="visually-hidden">Table</span></> },
                ]}
              />
            </span>
          )}
          {choices}
        </div>
      )}
      {note}
      {!hasData ? (
        <EmptyNote icon={ChartColumn} text={emptyText} />
      ) : showTable ? (
        <OpenableTable className="chart__table-wrap" label={`${title}, table`} opens={rows.some((row) => row.open)}>
          <table className="chart__table">
            <thead>
              <tr>
                {columns.map((column, index) => (
                  <th key={column} scope="col" className={index < textColumns ? 'is-text' : undefined}>
                    {column}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.key} onClick={row.open} className={row.open && 'is-openable'} data-testid="table-row">
                  {/* The button is for the keyboard: its press reaches the row like a tap anywhere on it. */}
                  {row.cells.map((cell, index) => (index === 0 ? <th key="head" scope="row">{row.open ? <button type="button" className="chart__row-open">{cell}</button> : cell}</th> : <td key={columns[index]} className={index < textColumns ? 'is-text' : undefined}>{cell}</td>))}
                </tr>
              ))}
            </tbody>
          </table>
        </OpenableTable>
      ) : (
        children
      )}
    </figure>
  );
}
