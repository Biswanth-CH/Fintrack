import { useId, useState, type ReactNode } from 'react';

interface ChartFrameProps {
  title: string;
  /** Between the title and the chart: a legend or a switch. */
  aside?: ReactNode;
  hasData: boolean;
  emptyText: string;
  columns: string[];
  rows: { key: string; cells: string[] }[];
  children: ReactNode;
}

/** Title, Chart/Table switch and empty state shared by every chart. The table holds each exact value. */
export function ChartFrame({ title, aside, hasData, emptyText, columns, rows, children }: ChartFrameProps) {
  const [showTable, setShowTable] = useState(false);
  const titleId = useId();
  return (
    <figure className="chart" aria-labelledby={titleId}>
      <figcaption className="chart__head">
        <span id={titleId} className="chart__title">
          {title}
        </span>
        {hasData && (
          <button type="button" className="link-button chart__toggle" onClick={() => setShowTable((v) => !v)} aria-pressed={showTable}>
            {showTable ? 'Chart' : 'Table'}
          </button>
        )}
      </figcaption>
      {hasData && aside}
      {!hasData ? (
        <p className="chart__empty">{emptyText}</p>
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

export function ChartLegend({ items }: { items: { key: string; label: string; colorVar: string }[] }) {
  return (
    <span className="chart__legend">
      {items.map((s) => (
        <span key={s.key} className="chart__legend-item">
          <span className="chart__swatch" style={{ background: `var(${s.colorVar})` }} aria-hidden="true" />
          {s.label}
        </span>
      ))}
    </span>
  );
}
