import { createContext, useContext } from 'react';
import { LabelledSwitch } from './LabelledSwitch';
import type { Scale } from './scale';

/** Whether marks carry percentages instead of amounts. One choice for a chart and all that opens from it. */
export const FigureMode = createContext<{ percent: boolean; setPercent: (on: boolean) => void }>({ percent: false, setPercent: () => undefined });

/** Amounts or percentages on the bars, points and slices. */
export function FigureSwitch({ unit }: { unit: Scale['unit'] }) {
  const { percent, setPercent } = useContext(FigureMode);
  const name = (sign: string, words: string) => (
    <>
      <span aria-hidden="true">{sign}</span>
      <span className="visually-hidden">{words}</span>
    </>
  );
  return (
    <LabelledSwitch
      caption="Value"
      className="segmented--compact chart-switch"
      label="Shown on the chart"
      testPrefix="figure-"
      value={percent ? 'percent' : 'amount'}
      onChange={(next) => setPercent(next === 'percent')}
      options={[
        { value: 'amount', label: name(unit, unit === '#' ? 'Number' : 'Amount') },
        { value: 'percent', label: name('%', 'Percentage') },
      ]}
    />
  );
}
