import { useId, useState, type ReactNode } from 'react';
import { ChartColumn } from 'lucide-react';
import { EmptyNote } from '../EmptyNote';

interface ChartFrameProps {
  title: string;
  /** Between the title and the chart: a legend or a switch. */
  aside?: ReactNode;
  /** In the top right corner, beside Table: how the chart is drawn. Gone while the table shows. */
  corner?: ReactNode;
  /** It chooses what is shown, not how (e.g. the period), so it stays with the table and when there is nothing to show. */
  asideAlways?: boolean;
  hasData: boolean;
  emptyText: string;
  columns: string[];
  rows: { key: string; cells: string[] }[];
  children: ReactNode;
}

/** Title, Chart/Table switch and empty state shared by every chart. The table holds each exact value. */
export function ChartFrame({ title, aside, corner, asideAlways = false, hasData, emptyText, columns, rows, children }: ChartFrameProps) {
  const [showTable, setShowTable] = useState(false);
  const titleId = useId();
  return (
    <figure className="chart" aria-labelledby={titleId}>
      <figcaption className="chart__head">
        <span id={titleId} className="chart__title">
          {title}
        </span>
        {hasData && (
          <span className="chart__corner">
            {!showTable && corner}
            <button type="button" className="link-button chart__toggle" onClick={() => setShowTable((v) => !v)} aria-pressed={showTable}>
              {showTable ? 'Chart' : 'Table'}
            </button>
          </span>
        )}
      </figcaption>
      {(asideAlways || (hasData && !showTable)) && aside}
      {!hasData ? (
        <EmptyNote icon={ChartColumn} text={emptyText} />
      ) : showTable ? (
        <div className="chart__table-wrap">
          <table className="chart__table">
            <thead>
              <tr>
                {columns.map((column) => (
                  <th key={column} scope="col">
                    {column}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.key}>
                  {row.cells.map((cell, index) => (index === 0 ? <th key="head" scope="row">{cell}</th> : <td key={columns[index]}>{cell}</td>))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        children
      )}
    </figure>
  );
}
