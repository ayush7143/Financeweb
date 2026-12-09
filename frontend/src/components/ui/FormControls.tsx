import React, { useEffect } from 'react';
import { motion } from 'framer-motion';
import { Loader2, Check } from 'lucide-react';
import { TIMINGS } from '../motion/MotionPrimitives';

export const FormSection: React.FC<{
  title: string;
  description?: string;
  children: React.ReactNode;
}> = ({ title, description, children }) => (
  <div className="space-y-3 pt-2 border-t border-slate-100 dark:border-slate-800 first:border-t-0 first:pt-0">
    <div>
      <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
        {title}
      </h4>
      {description && <p className="text-[11px] text-slate-400 mt-0.5">{description}</p>}
    </div>
    {children}
  </div>
);

export const FormField: React.FC<{
  label: string;
  required?: boolean;
  error?: string;
  hint?: string;
  htmlFor?: string;
  children: React.ReactNode;
}> = ({ label, required, error, hint, htmlFor, children }) => (
  <div className="space-y-1">
    <label
      htmlFor={htmlFor}
      className="block text-xs font-medium text-slate-700 dark:text-slate-300"
    >
      {label}
      {required && <span className="text-rose-500 ml-0.5">*</span>}
    </label>
    {children}
    {error ? (
      <motion.p
        initial={{ opacity: 0, y: -2 }}
        animate={{ opacity: 1, y: 0 }}
        className="text-[11px] text-rose-600 font-medium"
      >
        {error}
      </motion.p>
    ) : hint ? (
      <p className="text-[11px] text-slate-400">{hint}</p>
    ) : null}
  </div>
);

export const inputCls =
  'w-full h-10 px-3 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 transition-colors focus:outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20 disabled:opacity-50';

export const selectCls =
  'w-full h-10 px-3 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 transition-colors focus:outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20 disabled:opacity-50';

export const SubmitButton: React.FC<{
  loading?: boolean;
  success?: boolean;
  disabled?: boolean;
  label: string;
  loadingLabel?: string;
  variant?: 'primary' | 'danger';
  className?: string;
}> = ({
  loading = false,
  success = false,
  disabled = false,
  label,
  loadingLabel = 'Saving...',
  variant = 'primary',
  className = '',
}) => {
  const colorCls =
    variant === 'danger'
      ? 'bg-rose-600 btn-wave btn-wave-danger'
      : 'bg-emerald-600 btn-wave btn-wave-primary';

  return (
    <motion.button
      type="submit"
      disabled={loading || disabled}
      whileTap={{ scale: 0.985 }}
      transition={{ duration: TIMINGS.micro }}
      className={`group inline-flex items-center justify-center gap-2 h-10 px-5 rounded-xl text-white text-xs font-semibold shadow-xs transition-colors disabled:opacity-50 disabled:cursor-not-allowed ${colorCls} ${className}`}
    >
      {loading ? (
        <>
          <Loader2 className="w-4 h-4 animate-spin" />
          <span>{loadingLabel}</span>
        </>
      ) : success ? (
        <>
          <Check className="w-4 h-4" />
          <span>Saved</span>
        </>
      ) : (
        <span className={!disabled ? 'hover-slide-text' : undefined}>{label}</span>
      )}
    </motion.button>
  );
};

export interface ActionButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'secondary' | 'danger';
  loading?: boolean;
  icon?: React.ReactNode;
}

export const ActionButton: React.FC<ActionButtonProps> = ({
  variant = 'primary',
  loading = false,
  disabled = false,
  icon,
  children,
  className = '',
  type = 'button',
  ...rest
}) => {
  const variantCls =
    variant === 'danger'
      ? 'bg-rose-600 text-white btn-wave btn-wave-danger shadow-xs'
      : variant === 'secondary'
        ? 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 hover:border-emerald-500 text-slate-700 dark:text-slate-200 btn-wave btn-wave-secondary'
        : 'bg-emerald-600 text-white btn-wave btn-wave-primary shadow-sm shadow-emerald-600/20';

  return (
    <button
      type={type}
      disabled={disabled || loading}
      className={`group inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold transition-colors disabled:opacity-50 disabled:cursor-not-allowed ${variantCls} ${className}`}
      {...rest}
    >
      {loading ? <Loader2 className="w-4 h-4 animate-spin shrink-0" /> : icon}
      <span className={!disabled && !loading ? 'hover-slide-text' : undefined}>{children}</span>
    </button>
  );
};

export function useUnsavedChangesWarning(isDirty: boolean) {
  useEffect(() => {
    const handler = (e: BeforeUnloadEvent) => {
      if (!isDirty) return;
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', handler);
    return () => window.removeEventListener('beforeunload', handler);
  }, [isDirty]);
}
