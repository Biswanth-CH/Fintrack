import { Database } from 'lucide-react';
import { Brand } from '../components/Brand';

/** Shown when the build has no valid Supabase settings (adapted from GymTrack). */
export function SetupRequiredPage({ problems }: { problems: string[] }) {
  return (
    <div className="page auth-page">
      <Brand />
      <section className="card auth-card" aria-labelledby="setup-heading">
        <div className="empty-state__icon">
          <Database size={28} aria-hidden="true" />
        </div>
        <h2 id="setup-heading" className="auth-card__title">
          FinTrack isn’t connected to Supabase yet
        </h2>
        <p className="card__text">This build was made without FinTrack’s Supabase settings, so it can’t sign in.</p>
        <ul className="setup-problems">
          {problems.map((problem) => (
            <li key={problem}>{problem}</li>
          ))}
        </ul>
        <p className="card__text">
          Create <code>.env.local</code> from <code>.env.example</code> with FinTrack’s own project URL and publishable key (never GymTrack’s), then restart{' '}
          <code>npm run dev</code>. See <strong>notes/SUPABASE_SETUP.md</strong>.
        </p>
      </section>
    </div>
  );
}
