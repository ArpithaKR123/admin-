import React from 'react';
import { AlertCircle, RefreshCw } from 'lucide-react';

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    let displayMsg = error.message || 'An unexpected error occurred.';
    try {
      const parsed = JSON.parse(displayMsg) as { error?: string; path?: string; operationType?: string };
      if (parsed && parsed.error) {
        displayMsg = `Cloud storage error (${parsed.operationType || 'operation'} on ${
          parsed.path || 'database'
        }): ${parsed.error}`;
      }
    } catch {
      // Keep plain message
    }
    return { hasError: true, message: displayMsg };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo) {
    console.error('Application ErrorBoundary caught error:', error, info);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-light-background text-light-on-background flex items-center justify-center p-6">
          <div className="max-w-md w-full bg-light-surface border border-light-outline-variant rounded-lg p-6 flex flex-col gap-4 shadow-sm">
            <div className="flex items-center gap-2.5 text-light-error">
              <AlertCircle className="w-5 h-5 shrink-0" />
              <h1 className="font-headline text-[18px] font-bold">NEXVIA Recovery Notice</h1>
            </div>
            <p className="text-[13px] text-light-on-surface-variant leading-relaxed">
              {this.state.message}
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="inline-flex items-center justify-center gap-2 px-4 py-2 rounded bg-light-primary text-white text-[13px] font-semibold hover:opacity-95"
            >
              <RefreshCw className="w-4 h-4" />
              <span>Reload Application</span>
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
