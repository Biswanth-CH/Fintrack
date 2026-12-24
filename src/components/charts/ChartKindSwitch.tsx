import { ChartColumn, ChartPie, ChartSpline } from 'lucide-react';
import { withChartKind, type ChartKind } from '../../domain/uiPreferences';
import { updateUiPreferences } from '../../store/uiPreferencesStore';
import { LabelledSwitch } from './LabelledSwitch';

const KINDS = {
  bar: { icon: ChartColumn, name: 'Bars' },
  line: { icon: ChartSpline, name: 'Line' },
  pie: { icon: ChartPie, name: 'Pie' },
};

/** How a chart is drawn, remembered for its card. */
export function ChartKindSwitch({ id, ...rest }: { id: string; value: ChartKind; kinds: readonly ChartKind[] }) {
  return <ChartKindButtons {...rest} onChange={(next) => updateUiPreferences((p) => withChartKind(p, id, next))} />;
}

export function ChartKindButtons({ value, kinds, onChange }: { value: ChartKind; kinds: readonly ChartKind[]; onChange: (kind: ChartKind) => void }) {
  return (
    <LabelledSwitch
      caption="Chart"
      className="segmented--compact chart-switch"
      label="Chart type"
      testPrefix="chart-"
      value={value}
      onChange={onChange}
      options={kinds.map((kind) => {
        const { icon: Icon, name } = KINDS[kind];
        return { value: kind, label: <><Icon size={15} aria-hidden="true" /> <span className="visually-hidden">{name}</span></> };
      })}
    />
  );
}
