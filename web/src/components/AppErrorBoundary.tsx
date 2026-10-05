import { Component, type ReactNode } from "react";

interface State {
  failed: boolean;
}

// A page that throws while drawing shouldn't leave a blank screen. The shell stays; only the page is replaced.
export class AppErrorBoundary extends Component<{ children: ReactNode }, State> {
  state: State = { failed: false };

  static getDerivedStateFromError(): State {
    return { failed: true };
  }

  render(): ReactNode {
    if (!this.state.failed) return this.props.children;
    return (
      <main id="main" tabIndex={-1} className="mx-auto w-full max-w-(--content-max) px-4 py-16 text-center">
        <h1 className="m-0 t-title text-(--text-primary)">Something went wrong</h1>
        <p className="mx-auto mt-2 max-w-md t-body text-(--text-secondary)">This page couldn't be shown. Your work elsewhere is safe. Reload to try again.</p>
        <button
          type="button"
          onClick={() => window.location.reload()}
          className="mt-6 inline-flex min-h-(--control-md) cursor-pointer items-center rounded-(--radius-lg) border-0 bg-(--action-primary) px-5 font-[inherit] t-callout font-semibold text-(--text-inverse)"
        >
          Reload
        </button>
      </main>
    );
  }
}
