import { Component, type ErrorInfo, type ReactNode } from "react";

type Props = { children: ReactNode };
type State = { failed: boolean };

// Last line of defence: a render-time exception shows a message instead of unmounting to a white page.
export class ErrorBoundary extends Component<Props, State> {
  state: State = { failed: false };

  static getDerivedStateFromError(): State {
    return { failed: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error("Render crash caught by ErrorBoundary", error, info.componentStack);
  }

  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <div role="alert" data-testid="error-boundary" className="flex min-h-screen flex-col items-center justify-center gap-4 p-6 text-center">
        <p>Something went wrong on this page. Reload to try again.</p>
        <button type="button" className="rounded-md border px-4 py-2" onClick={() => window.location.reload()}>
          Reload
        </button>
      </div>
    );
  }
}
