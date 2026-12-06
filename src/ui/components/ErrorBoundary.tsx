import { Component, type ReactNode } from 'react';

/** Last-resort UI guard: a rendering bug must never leave a blank, silent page. */
export class ErrorBoundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  override state: { error: Error | null } = { error: null };
  static getDerivedStateFromError(error: Error) {
    return { error };
  }
  override render() {
    if (!this.state.error) return this.props.children;
    return (
      <div className="m-4 rounded-2xl border border-danger/30 bg-danger/10 p-4 text-sm text-[#ffa39b]">
        <b>Something went wrong while rendering this view.</b>
        <pre className="mt-2 whitespace-pre-wrap font-mono text-xs opacity-80">{this.state.error.message}</pre>
        <button className="mt-3 rounded-lg bg-white/10 px-3 py-1.5 text-mist-100" onClick={() => location.reload()}>
          Reload view
        </button>
      </div>
    );
  }
}
