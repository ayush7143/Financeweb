import React from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import { ShieldCheck, Lock, Activity, Sparkles } from 'lucide-react';
import { AnimatedPage } from '../motion/MotionPrimitives';

const PARTICLES = [
  { x: '14%', y: '22%', size: 6, delay: 0, dur: 6 },
  { x: '78%', y: '18%', size: 8, delay: 0.8, dur: 7 },
  { x: '62%', y: '68%', size: 5, delay: 1.4, dur: 5.5 },
  { x: '24%', y: '76%', size: 7, delay: 0.4, dur: 6.8 },
  { x: '84%', y: '48%', size: 6, delay: 1.9, dur: 6.2 },
  { x: '42%', y: '34%', size: 4, delay: 1.1, dur: 5.8 },
];

export const AuthSplitLayout: React.FC<{
  children: React.ReactNode;
  subtitle?: string;
  cardClassName?: string;
}> = ({
  children,
  subtitle = 'Enterprise Multi-Tenant Finance, Payroll & Governance',
  cardClassName = 'max-w-md',
}) => {
  const reduced = useReducedMotion();

  return (
    <div className="min-h-screen grid grid-cols-1 lg:grid-cols-12 bg-slate-950 text-slate-100 overflow-hidden">
      {/* Left Branded Animated Panel */}
      <div className="hidden lg:flex lg:col-span-6 xl:col-span-7 relative flex-col justify-between p-12 bg-gradient-to-br from-slate-950 via-slate-900 to-emerald-950/60 border-r border-slate-800/80 overflow-hidden">
        {/* Animated Glowing Ambient Orbs */}
        <motion.div
          animate={
            reduced
              ? undefined
              : {
                  x: [0, 30, -20, 0],
                  y: [0, -25, 18, 0],
                  scale: [1, 1.08, 0.96, 1],
                }
          }
          transition={{ duration: 14, repeat: Infinity, ease: 'easeInOut' }}
          className="pointer-events-none absolute -top-24 -left-24 w-96 h-96 rounded-full bg-emerald-500/15 blur-3xl"
        />
        <motion.div
          animate={
            reduced
              ? undefined
              : {
                  x: [0, -35, 20, 0],
                  y: [0, 22, -20, 0],
                  scale: [1, 0.94, 1.06, 1],
                }
          }
          transition={{ duration: 18, repeat: Infinity, ease: 'easeInOut' }}
          className="pointer-events-none absolute bottom-0 right-0 w-[28rem] h-[28rem] rounded-full bg-teal-400/10 blur-3xl"
        />

        {/* Floating Subtle Particles */}
        {PARTICLES.map((p, idx) => (
          <motion.span
            key={idx}
            style={{ left: p.x, top: p.y, width: p.size, height: p.size }}
            animate={
              reduced
                ? undefined
                : {
                    y: [0, -14, 0],
                    opacity: [0.25, 0.75, 0.25],
                  }
            }
            transition={{
              duration: p.dur,
              delay: p.delay,
              repeat: Infinity,
              ease: 'easeInOut',
            }}
            className="pointer-events-none absolute rounded-full bg-emerald-400/60 shadow-[0_0_12px_rgba(16,185,129,0.7)]"
          />
        ))}

        {/* Top Brand Lockup */}
        <div className="relative z-10 flex items-center gap-3">
          <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-emerald-500 to-emerald-700 text-white flex items-center justify-center font-bold text-base shadow-lg shadow-emerald-600/30">
            FC
          </div>
          <div>
            <p className="text-lg font-bold tracking-tight text-white">FinCore Enterprise</p>
            <p className="text-xs text-emerald-400/90 font-medium">{subtitle}</p>
          </div>
        </div>

        {/* Center Visual: Abstract Financial Chart & Connecting Nodes */}
        <div className="relative z-10 my-auto py-8 max-w-xl">
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-500/10 border border-emerald-500/25 text-emerald-300 text-[11px] font-semibold mb-5">
            <Sparkles className="w-3.5 h-3.5" />
            SOC-Ready Double-Entry &amp; Granular RBAC
          </div>
          <h2 className="text-3xl xl:text-4xl font-bold tracking-tight text-white leading-tight">
            Unified Financial Control,{' '}
            <span className="text-transparent bg-clip-text bg-gradient-to-r from-emerald-400 to-teal-300">
              Built for Audit Precision.
            </span>
          </h2>
          <p className="text-sm text-slate-400 mt-4 leading-relaxed max-w-lg">
            Real-time general ledger reconciliation, multi-stage approvals, payroll disbursement, GST
            compliance, and Super Admin governance across every organization.
          </p>

          {/* Animated SVG Chart + Connecting Lines */}
          <div className="mt-8 rounded-2xl bg-slate-900/75 border border-slate-800/90 p-5 backdrop-blur-md shadow-2xl">
            <div className="flex items-center justify-between text-xs mb-3">
              <span className="text-slate-400 font-medium">Real-Time Treasury &amp; Ledger Flow</span>
              <span className="text-emerald-400 font-semibold">+18.4% Net Margin</span>
            </div>
            <svg viewBox="0 0 420 110" className="w-full h-24 overflow-visible" aria-hidden="true">
              <defs>
                <linearGradient id="authLineGrad" x1="0" y1="0" x2="1" y2="0">
                  <stop offset="0%" stopColor="#10b981" />
                  <stop offset="100%" stopColor="#2dd4bf" />
                </linearGradient>
                <linearGradient id="authAreaGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#10b981" stopOpacity="0.28" />
                  <stop offset="100%" stopColor="#10b981" stopOpacity="0" />
                </linearGradient>
              </defs>
              {/* Grid lines */}
              <line x1="0" y1="25" x2="420" y2="25" stroke="rgba(148,163,184,0.1)" strokeDasharray="4 4" />
              <line x1="0" y1="60" x2="420" y2="60" stroke="rgba(148,163,184,0.1)" strokeDasharray="4 4" />
              <line x1="0" y1="95" x2="420" y2="95" stroke="rgba(148,163,184,0.1)" strokeDasharray="4 4" />

              <path
                d="M 8 88 C 65 82, 90 54, 145 58 C 200 62, 235 28, 285 36 C 335 44, 370 16, 412 12 L 412 105 L 8 105 Z"
                fill="url(#authAreaGrad)"
              />
              <motion.path
                d="M 8 88 C 65 82, 90 54, 145 58 C 200 62, 235 28, 285 36 C 335 44, 370 16, 412 12"
                fill="none"
                stroke="url(#authLineGrad)"
                strokeWidth="2.5"
                strokeLinecap="round"
                initial={reduced ? undefined : { pathLength: 0, opacity: 0.4 }}
                animate={{ pathLength: 1, opacity: 1 }}
                transition={{ duration: 1.4, ease: 'easeOut' }}
              />
              {[
                { cx: 8, cy: 88 },
                { cx: 145, cy: 58 },
                { cx: 285, cy: 36 },
                { cx: 412, cy: 12 },
              ].map((pt, idx) => (
                <motion.circle
                  key={idx}
                  cx={pt.cx}
                  cy={pt.cy}
                  r="4"
                  fill="#10b981"
                  stroke="#0f172a"
                  strokeWidth="2"
                  initial={reduced ? undefined : { scale: 0 }}
                  animate={{ scale: 1 }}
                  transition={{ delay: 0.2 + idx * 0.2, duration: 0.3 }}
                />
              ))}
            </svg>
          </div>
        </div>

        {/* Bottom Security Badges */}
        <div className="relative z-10 grid grid-cols-3 gap-4 pt-6 border-t border-slate-800/70 text-xs text-slate-400">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0" />
            <span>Dynamic RBAC Guards</span>
          </div>
          <div className="flex items-center gap-2">
            <Lock className="w-4 h-4 text-emerald-400 shrink-0" />
            <span>JWT + OAuth 2.0</span>
          </div>
          <div className="flex items-center gap-2">
            <Activity className="w-4 h-4 text-emerald-400 shrink-0" />
            <span>Immutable Audit Trail</span>
          </div>
        </div>
      </div>

      {/* Right Form Panel */}
      <div className="lg:col-span-6 xl:col-span-5 flex flex-col items-center justify-center p-6 sm:p-10 bg-slate-950 relative overflow-y-auto">
        <div className="lg:hidden flex items-center gap-2.5 mb-6">
          <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-emerald-500 to-emerald-700 text-white flex items-center justify-center font-bold text-sm shadow-md shadow-emerald-600/20">
            FC
          </div>
          <span className="font-bold text-base text-white">FinCore Enterprise</span>
        </div>

        <AnimatedPage
          className={`w-full ${cardClassName} bg-slate-900/95 border border-slate-800 rounded-2xl p-7 sm:p-8 shadow-2xl`}
        >
          {children}
        </AnimatedPage>
      </div>
    </div>
  );
};
