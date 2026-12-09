import React from 'react';
import { Link } from 'react-router-dom';
import { ShieldOff, FileQuestion, AlertTriangle, RefreshCw } from 'lucide-react';

export const ForbiddenPage: React.FC = () => (
  <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-10 text-center max-w-md mx-auto my-12 shadow-card">
    <div className="w-12 h-12 rounded-2xl bg-rose-50 dark:bg-rose-950/60 text-rose-600 flex items-center justify-center mx-auto mb-4">
      <ShieldOff className="w-6 h-6" />
    </div>
    <p className="text-xs font-mono uppercase tracking-wider text-rose-600 mb-1">403 Forbidden</p>
    <h2 className="text-lg font-bold text-slate-900 dark:text-white">Access Restricted</h2>
    <p className="text-xs text-slate-500 dark:text-slate-400 mt-2">
      Your active role does not grant permission to view this module. Contact your organization administrator if access is required.
    </p>
    <Link
      to="/"
      className="inline-block mt-5 px-4 py-2 rounded-xl bg-slate-900 dark:bg-emerald-600 text-white text-xs font-semibold"
    >
      Return to Dashboard
    </Link>
  </div>
);

export const NotFoundPage: React.FC = () => (
  <div className="min-h-[70vh] flex items-center justify-center p-4">
    <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-10 text-center max-w-md w-full shadow-card">
      <div className="w-12 h-12 rounded-2xl bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 flex items-center justify-center mx-auto mb-4">
        <FileQuestion className="w-6 h-6" />
      </div>
      <p className="text-xs font-mono uppercase tracking-wider text-slate-400 mb-1">404 Not Found</p>
      <h2 className="text-lg font-bold text-slate-900 dark:text-white">Page Not Found</h2>
      <p className="text-xs text-slate-500 dark:text-slate-400 mt-2">
        The requested route does not exist or has moved.
      </p>
      <Link
        to="/"
        className="inline-block mt-5 px-4 py-2 rounded-xl bg-emerald-600 text-white text-xs font-semibold"
      >
        Go to Dashboard
      </Link>
    </div>
  </div>
);

export const ErrorStateBanner: React.FC<{
  title?: string;
  message: string;
  onRetry?: () => void;
}> = ({ title = 'Unable to load data', message, onRetry }) => (
  <div
    role="alert"
    className="bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3"
  >
    <div className="flex items-start gap-3">
      <AlertTriangle className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" />
      <div>
        <p className="text-xs font-semibold text-rose-900 dark:text-rose-100">{title}</p>
        <p className="text-xs text-rose-700 dark:text-rose-300 mt-0.5">{message}</p>
      </div>
    </div>
    {onRetry && (
      <button
        type="button"
        onClick={onRetry}
        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white dark:bg-slate-900 border border-rose-200 dark:border-rose-800 text-xs font-semibold text-rose-700 dark:text-rose-200"
      >
        <RefreshCw className="w-3.5 h-3.5" /> Retry
      </button>
    )}
  </div>
);

interface BoundaryState {
  hasError: boolean;
  message: string;
}

export class AppErrorBoundary extends React.Component<
  { children: React.ReactNode },
  BoundaryState
> {
  state: BoundaryState = { hasError: false, message: '' };

  static getDerivedStateFromError(error: Error): BoundaryState {
    return { hasError: true, message: error.message || 'Unexpected rendering error' };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-slate-950 p-4">
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-8 max-w-md w-full text-center shadow-card">
            <AlertTriangle className="w-10 h-10 text-rose-600 mx-auto mb-3" />
            <p className="text-xs font-mono uppercase text-rose-600">500 Application Error</p>
            <h2 className="text-lg font-bold mt-1">Something went wrong</h2>
            <p className="text-xs text-slate-500 mt-2">{this.state.message}</p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="mt-5 px-4 py-2 rounded-xl bg-emerald-600 text-white text-xs font-semibold"
            >
              Reload Application
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
