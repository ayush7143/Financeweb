import React from 'react';
import { motion } from 'framer-motion';
import { Loader2 } from 'lucide-react';

export const ShimmerBox: React.FC<{ className?: string }> = ({ className = '' }) => (
  <div className={`shimmer-bg rounded-lg ${className}`} aria-hidden="true" />
);

export const AppBootLoader: React.FC<{ message?: string }> = ({
  message = 'Initializing secure workspace...',
}) => (
  <div
    role="status"
    aria-live="polite"
    className="min-h-screen flex flex-col items-center justify-center bg-slate-50 dark:bg-slate-950 px-4"
  >
    <motion.div
      initial={{ opacity: 0, scale: 0.92 }}
      animate={{ opacity: 1, scale: 1 }}
      transition={{ duration: 0.25 }}
      className="flex flex-col items-center"
    >
      <div className="w-14 h-14 rounded-2xl bg-gradient-to-br from-emerald-500 to-emerald-700 text-white flex items-center justify-center font-bold text-xl shadow-lg shadow-emerald-600/20 mb-4">
        FC
      </div>
      <p className="text-sm font-semibold text-slate-900 dark:text-white">FinCore Enterprise</p>
      <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 mb-4">{message}</p>
      <div className="w-48 h-1.5 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
        <motion.div
          initial={{ x: '-100%' }}
          animate={{ x: '100%' }}
          transition={{ repeat: Infinity, duration: 1.2, ease: 'easeInOut' }}
          className="h-full w-1/2 rounded-full bg-emerald-600"
        />
      </div>
    </motion.div>
  </div>
);

export const DashboardSkeleton: React.FC = () => (
  <div className="space-y-6" aria-label="Loading dashboard">
    <div className="flex flex-wrap justify-between gap-4">
      <div className="space-y-2">
        <ShimmerBox className="h-7 w-64" />
        <ShimmerBox className="h-4 w-48" />
      </div>
      <div className="flex gap-2">
        <ShimmerBox className="h-9 w-24 rounded-xl" />
        <ShimmerBox className="h-9 w-28 rounded-xl" />
        <ShimmerBox className="h-9 w-9 rounded-xl" />
      </div>
    </div>

    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
      {Array.from({ length: 8 }).map((_, i) => (
        <div
          key={i}
          className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-5 space-y-3"
        >
          <div className="flex justify-between">
            <ShimmerBox className="h-3.5 w-24" />
            <ShimmerBox className="h-8 w-8 rounded-xl" />
          </div>
          <ShimmerBox className="h-7 w-32" />
          <ShimmerBox className="h-3 w-28" />
        </div>
      ))}
    </div>

    <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
      <div className="xl:col-span-2 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-5 space-y-4">
        <ShimmerBox className="h-5 w-48" />
        <ShimmerBox className="h-64 w-full rounded-xl" />
      </div>
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-5 space-y-4">
        <ShimmerBox className="h-5 w-40" />
        <ShimmerBox className="h-64 w-full rounded-xl" />
      </div>
    </div>

    <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-5 space-y-3">
      <ShimmerBox className="h-5 w-44" />
      {Array.from({ length: 4 }).map((_, i) => (
        <ShimmerBox key={i} className="h-10 w-full rounded-xl" />
      ))}
    </div>
  </div>
);

export const TableSkeleton: React.FC<{ columns?: number; rows?: number }> = ({
  columns = 6,
  rows = 6,
}) => (
  <>
    {Array.from({ length: rows }).map((_, rIdx) => (
      <tr key={rIdx}>
        {Array.from({ length: columns }).map((_, cIdx) => (
          <td key={cIdx} className="px-4 py-3.5">
            <ShimmerBox className={`h-4 ${cIdx === 0 ? 'w-24' : 'w-full'}`} />
          </td>
        ))}
      </tr>
    ))}
  </>
);

export const SectionLoader: React.FC<{ label?: string }> = ({ label = 'Loading...' }) => (
  <div className="flex items-center justify-center py-12 gap-2.5 text-xs text-slate-500">
    <Loader2 className="w-4 h-4 animate-spin text-emerald-600" />
    <span>{label}</span>
  </div>
);

export const InlineLoader: React.FC<{ label?: string }> = ({ label }) => (
  <span className="inline-flex items-center gap-1.5 text-xs text-slate-500">
    <Loader2 className="w-3.5 h-3.5 animate-spin text-emerald-600" />
    {label && <span>{label}</span>}
  </span>
);

export const PageTransitionSkeleton: React.FC = () => (
  <div className="space-y-5" aria-label="Loading view">
    <div className="flex items-center justify-between gap-4">
      <div className="space-y-2">
        <ShimmerBox className="h-7 w-52" />
        <ShimmerBox className="h-3.5 w-72" />
      </div>
      <ShimmerBox className="h-9 w-28 rounded-xl" />
    </div>
    <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-5 space-y-3">
      {Array.from({ length: 5 }).map((_, i) => (
        <ShimmerBox key={i} className="h-10 w-full rounded-xl" />
      ))}
    </div>
  </div>
);
