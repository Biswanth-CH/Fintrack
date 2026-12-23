import { useState } from 'react';
import { Palette, SwatchBook } from 'lucide-react';
import { ColorPresets, OwnColor } from '../components/AccentPicker';
import { PageHeader } from '../components/finance/PageHeader';
import { Segmented } from '../components/motion/PillBar';
import { setAccentColor } from '../services/accent';
import { errorMessage } from '../services/cloud/cloudErrors';
import { saveProfile, useFinance } from '../store/financeStore';
import { showToast } from '../store/toastStore';
import { isPresetColor } from '../utils/themeColor';
import type { PageProps } from './pageProps';

type Way = 'presets' | 'own';

const WAYS = [
  { value: 'presets', label: <><SwatchBook size={16} aria-hidden="true" /> Presets</> },
  { value: 'own', label: <><Palette size={16} aria-hidden="true" /> Your colour</> },
] as const satisfies readonly { value: Way; label: JSX.Element }[];

/** Profile → Custom theme: ready-made accent and pastel colours, or any colour from the wheel. */
export function ThemePage({ goBack }: PageProps) {
  const profile = useFinance((s) => s.profile);
  const [way, setWay] = useState<Way>(() => (isPresetColor(profile?.accentColor ?? null) ? 'presets' : 'own'));
  const save = (hex: string | null) => {
    setAccentColor(hex);
    if (!profile || profile.accentColor === hex) return;
    saveProfile({ accentColor: hex })
      .then(() => showToast(hex ? 'Theme updated' : 'Back to FinTrack green'))
      .catch((error: unknown) => showToast(errorMessage(error), 'error'));
  };
  return (
    <div className="page">
      <PageHeader title="Custom theme" onBack={goBack} />
      <Segmented label="Choose from" testPrefix="theme-way-" value={way} onChange={setWay} options={WAYS} />
      <section className="card">{way === 'presets' ? <ColorPresets onSave={save} disabled={!profile} /> : <OwnColor onSave={save} disabled={!profile} />}</section>
    </div>
  );
}
