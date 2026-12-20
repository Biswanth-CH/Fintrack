import type { ReactNode } from 'react';
import { EmptyState } from '../components/EmptyState';

/** Phase 0 stand-in for a screen whose content arrives in a later phase. Shows no invented data. */
export function PlaceholderPage({ icon, title, message }: { icon: ReactNode; title: string; message: string }) {
  return (
    <div className="page">
      <section className="card">
        <EmptyState icon={icon} title={title} message={message} />
      </section>
    </div>
  );
}
