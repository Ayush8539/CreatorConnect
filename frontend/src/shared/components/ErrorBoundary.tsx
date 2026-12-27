import { AlertTriangle, Home, RotateCcw } from "lucide-react";
import { Component, type ErrorInfo, type ReactNode } from "react";

interface ErrorBoundaryProps {
  children: ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = { hasError: false };

  static getDerivedStateFromError(): ErrorBoundaryState {
    return { hasError: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error("Unhandled UI error boundary catch", error, info);
  }

  render(): ReactNode {
    if (this.state.hasError) {
      return (
        <div className="flex min-h-screen items-center justify-center bg-bg p-6 text-text-primary">
          <div className="max-w-md rounded-window border border-border bg-surface p-8 text-center shadow-halo">
            <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-status-danger-bg text-status-danger">
              <AlertTriangle className="h-6 w-6" aria-hidden="true" />
            </span>
            <p className="mt-4 font-mono text-xs uppercase tracking-wider text-text-muted">
              500 · Unexpected error
            </p>
            <h1 className="mt-1 text-xl font-bold tracking-tight">Something went wrong</h1>
            <p className="mt-2 text-sm text-text-secondary">
              An unexpected error occurred while rendering this view. Your saved data is safe — try
              reloading or returning home.
            </p>
            <div className="mt-6 flex flex-wrap justify-center gap-3">
              <button
                type="button"
                onClick={() => window.location.reload()}
                className="inline-flex h-10 items-center justify-center gap-2 rounded-full bg-accent px-5 text-sm font-medium text-accent-fg hover:bg-accent-hover"
              >
                <RotateCcw className="h-4 w-4" aria-hidden="true" />
                Reload page
              </button>
              <a
                href="/"
                className="inline-flex h-10 items-center justify-center gap-2 rounded-full border border-border bg-surface px-5 text-sm font-medium text-text-primary hover:bg-surface-muted"
              >
                <Home className="h-4 w-4" aria-hidden="true" />
                Home
              </a>
            </div>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
