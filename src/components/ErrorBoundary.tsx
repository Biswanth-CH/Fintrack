import { Component, type ErrorInfo, type ReactNode } from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';

interface Props {
  children: ReactNode;
  /** Changing it clears the error (e.g. the page key, so another page can be opened). */
  resetKey?: string;
  /** Whole-app boundary: offers a reload instead of going back. */
  fullPage?: boolean;
}

interface State {
  error: Error | null;
}

/** A failed chunk download (offline before it was cached, or a new version was deployed). */
function isChunkLoadError(error: Error): boolean {
  return /Failed to fetch dynamically imported module|Importing a module script failed|error loading dynamically imported module/i.test(error.message);
}

/**
 * Catches a crash in one screen so the rest of FinTrack keeps working (Phase 9). Nothing is lost:
 * every change is already in the device's sync queue before a screen shows it.
 */
export class ErrorBoundary extends Component<Props, State> {
  override state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  override componentDidCatch(error: Error, info: ErrorInfo): void {
    // Kept in the console for debugging; no data is sent anywhere.
    console.error('FinTrack screen error', error, info.componentStack);
  }

  override componentDidUpdate(previous: Props): void {
    if (this.state.error && previous.resetKey !== this.props.resetKey) this.setState({ error: null });
  }

  override render() {
    const { error } = this.state;
    if (!error) return this.props.children;
    const chunk = isChunkLoadError(error);
    return (
      <div className={this.props.fullPage ? 'app' : 'page'} role="alert" data-testid="error-boundary">
        <section className="card error-panel">
          <AlertTriangle size={28} aria-hidden="true" className="error-panel__icon" />
          <h2 className="card__title">{chunk ? 'This screen isn’t available offline yet' : 'Something went wrong on this screen'}</h2>
          <p className="error-panel__text">
            {chunk
              ? 'Connect to the internet once to download it. Your data and unsynced changes are safe.'
              : 'Your data and unsynced changes are safe. Try again, or go back to Home.'}
          </p>
          <div className="error-panel__actions">
            <button type="button" className="button button--primary" onClick={() => (chunk || this.props.fullPage ? window.location.reload() : this.setState({ error: null }))}>
              <RotateCcw size={16} aria-hidden="true" /> {chunk || this.props.fullPage ? 'Reload' : 'Try again'}
            </button>
            {!this.props.fullPage && (
              <button
                type="button"
                className="button button--ghost"
                onClick={() => {
                  window.location.hash = '#/';
                }}
              >
                Go to Home
              </button>
            )}
          </div>
        </section>
      </div>
    );
  }
}
