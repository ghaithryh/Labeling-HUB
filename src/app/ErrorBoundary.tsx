import { Component, type ReactNode } from 'react';
import { AlertTriangle } from 'lucide-react';

interface Props {
  children: ReactNode;
  /** Changing this resets the boundary (e.g. the current view). */
  resetKey?: string;
}

/** Keeps one broken view from blanking the whole app; data in IndexedDB is untouched. */
export class ErrorBoundary extends Component<Props, { error: Error | null; key?: string }> {
  state: { error: Error | null; key?: string } = { error: null, key: this.props.resetKey };

  static getDerivedStateFromError(error: Error) {
    return { error };
  }

  static getDerivedStateFromProps(props: Props, state: { error: Error | null; key?: string }) {
    if (props.resetKey !== state.key) return { error: null, key: props.resetKey };
    return null;
  }

  componentDidCatch(error: Error) {
    console.error('[Labeling Hub] view crashed:', error);
  }

  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div role="alert" className="mx-auto flex max-w-md flex-col items-center px-6 py-16 text-center">
        <div className="mb-3 grid h-12 w-12 place-items-center rounded-2xl bg-danger-bg text-danger-fg">
          <AlertTriangle className="h-6 w-6" />
        </div>
        <h2 className="text-lg font-semibold">Something went wrong on this screen</h2>
        <p className="mt-1 text-sm text-fg-muted">Your data is safe on this device. Try another view, or reload.</p>
        <p className="mt-3 max-w-full break-words rounded-lg bg-surface-2 px-3 py-2 font-mono text-xs text-fg-muted">{this.state.error.message}</p>
        <button className="mt-4 h-11 rounded-xl bg-brand-600 px-4 text-sm font-semibold text-white" onClick={() => location.reload()}>
          Reload
        </button>
      </div>
    );
  }
}
