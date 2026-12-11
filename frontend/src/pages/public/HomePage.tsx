import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import {
  ArrowRight,
  BarChart3,
  BookOpen,
  Building2,
  CheckCircle2,
  CreditCard,
  Layers,
  PiggyBank,
  Receipt,
  ShieldCheck,
  User,
  Users,
} from 'lucide-react';
import { usePageSeo } from '../../utils/seo';
import {
  EASE_OUT,
  ScrollRevealCard,
  ScrollRevealGrid,
  ScrollRevealSection,
} from '../../components/motion/MotionPrimitives';

const PRODUCT_BENEFITS = [
  {
    title: 'Unified Financial Management',
    description:
      'Operate income, expenses, budgets, ledgers, and workflows together inside one structured system.',
    icon: Layers,
  },
  {
    title: 'Expense and Budget Tracking',
    description:
      'Capture vendor bills and reimbursements with attachment verification alongside live budget utilization.',
    icon: Receipt,
  },
  {
    title: 'Double-Entry Accounting',
    description:
      'Post balanced journal entries backed by chart of accounts, general ledger, trial balance, and balance sheet.',
    icon: BookOpen,
  },
  {
    title: 'Invoice and Payment Management',
    description:
      'Create tax-aware invoices, record payouts cleanly, and track completed, pending, and outstanding balances.',
    icon: CreditCard,
  },
  {
    title: 'Employee and Payroll Management',
    description:
      'Maintain employee records with bulk Excel imports and run structured salary and payroll disbursements.',
    icon: Users,
  },
  {
    title: 'Financial Reporting',
    description:
      'Generate Profit & Loss, Expense Summary, GST & Tax, Payroll, Cash Flow, and Budget vs Actual statements.',
    icon: BarChart3,
  },
  {
    title: 'Role-Based Access Control',
    description:
      'Enforce granular module permissions across Platform Super Admin, Company Super Admin, Managers, Accountants, and Viewers.',
    icon: ShieldCheck,
  },
  {
    title: 'Personal and Company Workspaces',
    description:
      'Separate isolated workspaces for personal money tracking and full multi-user company Finance ERP operations.',
    icon: PiggyBank,
  },
];

const HOW_IT_WORKS_STEPS = [
  {
    step: '01',
    title: 'Create your account',
    description: 'Sign up securely with your email and password or Google Workspace credentials.',
  },
  {
    step: '02',
    title: 'Choose Personal or Company workspace',
    description: 'Select an isolated personal workspace or register your organization for full team ERP.',
  },
  {
    step: '03',
    title: 'Configure your workspace',
    description: 'Set currency, company defaults, roles, budgets, and team permissions.',
  },
  {
    step: '04',
    title: 'Manage your financial operations',
    description: 'Record expenses, invoices, payments, payroll runs, and balanced journal entries.',
  },
  {
    step: '05',
    title: 'Monitor performance through reports and dashboards',
    description: 'Track cash flow, budget variance, and financial statements in real time.',
  },
];

export const HomePage: React.FC = () => {
  const reduced = useReducedMotion();
  const [previewWorkspace, setPreviewWorkspace] = useState<'business' | 'personal'>('business');

  usePageSeo({
    title: 'Fincore ERP — Manage Your Business & Personal Finances Smarter',
    description:
      'One unified platform to manage accounting, expenses, invoices, payroll, budgets, and financial operations with greater control and visibility.',
    path: '/',
  });

  return (
    <div>
      {/* Hero Section */}
      <section className="relative overflow-hidden border-b border-slate-800/80 bg-gradient-to-b from-slate-950 via-slate-950 to-slate-900">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-24 left-1/2 -translate-x-1/2 w-[780px] h-[360px] rounded-full bg-gradient-to-r from-emerald-500/12 via-sky-500/10 to-teal-500/12 blur-3xl"
        />

        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-14 sm:py-20 lg:py-24 relative z-10">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-center">
            <motion.div
              initial={reduced ? false : { opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: reduced ? 0 : 0.28, ease: EASE_OUT }}
              className="lg:col-span-6 space-y-6"
            >
              <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-emerald-500/10 border border-emerald-500/30 text-emerald-300 text-xs font-semibold">
                <ShieldCheck className="w-3.5 h-3.5" />
                Personal &amp; Multi-Company Finance Platform
              </div>

              <h1 className="text-3xl sm:text-4xl lg:text-5xl font-bold tracking-tight text-white leading-[1.15]">
                Manage Your Business Finances Smarter with{' '}
                <span className="text-transparent bg-clip-text bg-gradient-to-r from-emerald-400 to-sky-400">
                  Fincore ERP
                </span>
              </h1>

              <p className="text-sm sm:text-base text-slate-300 leading-relaxed max-w-xl">
                One unified platform to manage accounting, expenses, invoices, payroll, budgets and
                financial operations with greater control and visibility.
              </p>

              <div className="flex flex-wrap items-center gap-3 pt-1">
                <Link
                  to="/register"
                  className="btn-wave btn-wave-primary inline-flex items-center gap-2 h-11 px-6 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-sm font-semibold shadow-lg shadow-emerald-600/20 transition-colors"
                >
                  Get Started <ArrowRight className="w-4 h-4" />
                </Link>
                <Link
                  to="/features"
                  className="inline-flex items-center gap-2 h-11 px-5 rounded-xl border border-slate-700 bg-slate-900/90 hover:bg-slate-800 hover:border-slate-600 text-slate-100 text-sm font-semibold transition-colors"
                >
                  Explore Features
                </Link>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2 text-xs text-slate-300">
                <div className="flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                  <span>Double-entry ledger</span>
                </div>
                <div className="flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                  <span>Strict RBAC &amp; audit logs</span>
                </div>
                <div className="flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                  <span>Isolated workspaces</span>
                </div>
              </div>
            </motion.div>

            {/* Product UI Preview */}
            <motion.div
              initial={reduced ? false : { opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: reduced ? 0 : 0.32, delay: 0.06, ease: EASE_OUT }}
              className="lg:col-span-6"
            >
              <div className="rounded-2xl border border-slate-800 bg-slate-900/95 shadow-2xl overflow-hidden">
                <div className="px-4 py-3 border-b border-slate-800 bg-slate-950/80 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                      Workspace UI Preview
                    </span>
                  </div>
                  <div className="inline-flex rounded-lg bg-slate-900 border border-slate-800 p-0.5 text-[11px]">
                    <button
                      type="button"
                      onClick={() => setPreviewWorkspace('business')}
                      className={`relative px-2.5 py-1 rounded-md font-medium inline-flex items-center gap-1 transition-colors ${
                        previewWorkspace === 'business'
                          ? 'text-sky-300'
                          : 'text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      {previewWorkspace === 'business' && (
                        <motion.span
                          layoutId={reduced ? undefined : 'home-preview-mode-pill'}
                          transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                          className="absolute inset-0 rounded-md bg-sky-500/20 border border-sky-500/40"
                        />
                      )}
                      <span className="relative z-10 inline-flex items-center gap-1">
                        <Building2 className="w-3 h-3" /> Company ERP
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setPreviewWorkspace('personal')}
                      className={`relative px-2.5 py-1 rounded-md font-medium inline-flex items-center gap-1 transition-colors ${
                        previewWorkspace === 'personal'
                          ? 'text-emerald-300'
                          : 'text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      {previewWorkspace === 'personal' && (
                        <motion.span
                          layoutId={reduced ? undefined : 'home-preview-mode-pill'}
                          transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                          className="absolute inset-0 rounded-md bg-emerald-500/20 border border-emerald-500/40"
                        />
                      )}
                      <span className="relative z-10 inline-flex items-center gap-1">
                        <User className="w-3 h-3" /> Personal
                      </span>
                    </button>
                  </div>
                </div>

                <AnimatePresence mode="wait" initial={false}>
                  <motion.div
                    key={previewWorkspace}
                    initial={reduced ? false : { opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={reduced ? undefined : { opacity: 0, y: -6 }}
                    transition={{ duration: reduced ? 0 : 0.2, ease: EASE_OUT }}
                    className="p-5 space-y-4"
                  >
                    <div className="grid grid-cols-3 gap-3">
                      <div className="p-3 rounded-xl bg-slate-950/80 border border-slate-800">
                        <p className="text-[11px] text-slate-400">Workspace Scope</p>
                        <p className="text-xs sm:text-sm font-semibold text-white mt-1">
                          {previewWorkspace === 'business' ? 'Multi-Role ERP' : 'Private Personal'}
                        </p>
                      </div>
                      <div className="p-3 rounded-xl bg-slate-950/80 border border-slate-800">
                        <p className="text-[11px] text-slate-400">Core Modules</p>
                        <p className="text-xs sm:text-sm font-semibold text-emerald-400 mt-1">
                          {previewWorkspace === 'business' ? 'Ledger, Payroll, GST' : 'Income, Spend, Budgets'}
                        </p>
                      </div>
                      <div className="p-3 rounded-xl bg-slate-950/80 border border-slate-800">
                        <p className="text-[11px] text-slate-400">Access Control</p>
                        <p className="text-xs sm:text-sm font-semibold text-sky-400 mt-1">
                          {previewWorkspace === 'business' ? 'Granular RBAC' : 'Owner Isolated'}
                        </p>
                      </div>
                    </div>

                    <div className="rounded-xl bg-slate-950/75 border border-slate-800 p-4 space-y-2.5">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-semibold text-slate-200">
                          {previewWorkspace === 'business'
                            ? 'Company Operations Modules'
                            : 'Personal Finance Modules'}
                        </span>
                        <span className="text-[11px] text-emerald-400 font-medium">
                          Tenant Isolated
                        </span>
                      </div>
                      <div className="grid grid-cols-2 gap-2 text-xs">
                        {(previewWorkspace === 'business'
                          ? [
                              'Journal Entries & General Ledger',
                              'Trial Balance & Balance Sheet',
                              'Vendors, Invoices & Payments',
                              'Employees & Payroll Runs',
                              'Multi-Stage Expense Approvals',
                              'GST/TDS Tax & Audit Trails',
                            ]
                          : [
                              'Personal Income Tracking',
                              'Personal Expense History',
                              'Monthly Category Budgets',
                              'Net Savings & Cash-Flow View',
                              'Profit & Loss / Spend Reports',
                              'Private Workspace Settings',
                            ]
                        ).map((mod) => (
                          <div
                            key={mod}
                            className="flex items-center gap-2 px-2.5 py-2 rounded-lg bg-slate-900/90 border border-slate-800/80 text-slate-300"
                          >
                            <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 shrink-0" />
                            <span className="truncate">{mod}</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  </motion.div>
                </AnimatePresence>
              </div>
            </motion.div>
          </div>
        </div>
      </section>

      {/* Product Benefits */}
      <section id="capabilities" className="scroll-mt-20 py-16 sm:py-20 bg-slate-950 border-b border-slate-800/80">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <ScrollRevealSection className="max-w-2xl mb-10">
            <p className="text-xs font-semibold uppercase tracking-wider text-emerald-400">
              Platform Capabilities
            </p>
            <h2 className="text-2xl sm:text-3xl font-bold text-white mt-2">
              Structured financial control for every stage
            </h2>
            <p className="text-sm text-slate-400 mt-2">
              Every module works inside clear workspace boundaries with consistent accounting
              integrity and permission checks.
            </p>
          </ScrollRevealSection>

          <ScrollRevealGrid className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
            {PRODUCT_BENEFITS.map((item) => {
              const Icon = item.icon;
              return (
                <ScrollRevealCard
                  key={item.title}
                  className="p-5 rounded-2xl bg-slate-900/80 border border-slate-800 hover:border-emerald-500/40 hover:shadow-lg hover:shadow-emerald-950/20 transition-colors space-y-3"
                >
                  <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-emerald-500/15 to-sky-500/15 border border-emerald-500/25 flex items-center justify-center text-emerald-400">
                    <Icon className="w-5 h-5" />
                  </div>
                  <h3 className="text-sm font-semibold text-white">{item.title}</h3>
                  <p className="text-xs text-slate-400 leading-relaxed">{item.description}</p>
                </ScrollRevealCard>
              );
            })}
          </ScrollRevealGrid>
        </div>
      </section>

      {/* How It Works */}
      <section id="how-it-works" className="scroll-mt-20 py-16 sm:py-20 bg-slate-900/50 border-b border-slate-800/80">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <ScrollRevealSection className="max-w-2xl mb-10">
            <p className="text-xs font-semibold uppercase tracking-wider text-sky-400">
              How It Works
            </p>
            <h2 className="text-2xl sm:text-3xl font-bold text-white mt-2">
              From sign-up to organized financial visibility
            </h2>
          </ScrollRevealSection>

          <ScrollRevealGrid className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
            {HOW_IT_WORKS_STEPS.map((s) => (
              <ScrollRevealCard
                key={s.step}
                hoverLift={3}
                className="p-5 rounded-2xl bg-slate-900 border border-slate-800 hover:border-sky-500/40 transition-colors flex flex-col justify-between gap-3"
              >
                <span className="inline-flex w-fit px-2.5 py-0.5 rounded-full bg-emerald-500/10 border border-emerald-500/30 text-emerald-300 font-mono text-xs font-bold">
                  {s.step}
                </span>
                <div>
                  <h3 className="text-sm font-semibold text-white">{s.title}</h3>
                  <p className="text-xs text-slate-400 mt-1.5 leading-relaxed">{s.description}</p>
                </div>
              </ScrollRevealCard>
            ))}
          </ScrollRevealGrid>
        </div>
      </section>

      {/* Final CTA */}
      <section className="py-16 sm:py-20 bg-slate-950">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 text-center">
          <ScrollRevealSection>
            <div className="p-8 sm:p-12 rounded-3xl bg-gradient-to-br from-slate-900 via-slate-900 to-emerald-950/35 border border-slate-800 space-y-5 shadow-xl shadow-emerald-950/15">
              <h2 className="text-2xl sm:text-3xl font-bold text-white">
                Bring Your Financial Operations Together.
              </h2>
              <p className="text-sm text-slate-300 max-w-xl mx-auto">
                Start with a Personal workspace or onboard your organization into Fincore ERP in minutes.
              </p>
              <div className="flex flex-wrap justify-center gap-3 pt-1">
                <Link
                  to="/register"
                  className="btn-wave btn-wave-primary inline-flex items-center gap-2 h-11 px-6 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-sm font-semibold shadow-lg shadow-emerald-600/20 transition-colors"
                >
                  Get Started with Fincore <ArrowRight className="w-4 h-4" />
                </Link>
                <Link
                  to="/pricing"
                  className="inline-flex items-center gap-2 h-11 px-5 rounded-xl border border-slate-700 bg-slate-900 hover:bg-slate-800 text-slate-200 text-sm font-semibold transition-colors"
                >
                  View Plans
                </Link>
              </div>
            </div>
          </ScrollRevealSection>
        </div>
      </section>
    </div>
  );
};
