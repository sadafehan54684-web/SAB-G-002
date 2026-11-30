import React from 'react';

interface ErrorBoundaryProps {
  children: React.ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
}

export class ErrorBoundary extends React.Component<
  ErrorBoundaryProps,
  ErrorBoundaryState
> {
  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = {
      hasError: false,
      errorMessage: '',
    };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      errorMessage: error?.message || 'An unexpected rendering error occurred.',
    };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo): void {
    console.error('[ErrorBoundary]', error, info.componentStack);
  }

  private handleReload = (): void => {
    window.location.reload();
  };

  render(): React.ReactNode {
    if (this.state.hasError) {
      return (
        <div className="fixed inset-0 flex items-center justify-center overflow-x-hidden bg-[#0e1217] pt-[max(1rem,env(safe-area-inset-top))] pr-[max(1rem,env(safe-area-inset-right))] pb-[max(1rem,env(safe-area-inset-bottom))] pl-[max(1rem,env(safe-area-inset-left))] text-slate-100">
          <div className="max-h-full w-full max-w-md overflow-y-auto rounded-xl border border-slate-700/70 bg-[#151b23] p-5 shadow-xl sm:p-6">
            <h1 className="text-lg font-semibold text-white">
              Display Recovery Required
            </h1>
            <p className="mt-2 text-sm leading-relaxed text-slate-300">
              The 3D graphics session encountered an error and could not continue.
            </p>
            <div className="mt-4 rounded-lg border border-red-500/30 bg-red-950/40 px-3 py-2 font-mono text-xs text-red-200 break-words">
              {this.state.errorMessage}
            </div>
            <div className="mt-5 flex justify-end">
              <button
                type="button"
                onClick={this.handleReload}
                className="min-h-[44px] rounded-lg bg-amber-500 px-5 py-2.5 text-sm font-semibold text-slate-950 transition-colors hover:bg-amber-400 focus-visible:outline focus-visible:outline-2 focus-visible:outline-amber-400"
              >
                Reload Engine
              </button>
            </div>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
