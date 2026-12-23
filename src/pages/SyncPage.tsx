import { PageHeader } from '../components/finance/PageHeader';
import { SyncPanel } from '../components/SyncPanel';
import type { PageProps } from './pageProps';

/** Profile → Sync. */
export function SyncPage({ goBack }: PageProps) {
  return (
    <div className="page">
      <PageHeader title="Sync" onBack={goBack} />
      <SyncPanel />
    </div>
  );
}
