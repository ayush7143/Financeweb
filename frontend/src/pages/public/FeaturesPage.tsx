import React from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  BarChart3,
  BookOpen,
  CheckCircle2,
  Clock,
  CreditCard,
  Receipt,
  ShieldCheck,
  Sparkles,
  Users,
} from 'lucide-react';
import { usePageSeo } from '../../utils/seo';
import {
  ScrollRevealCard,
  ScrollRevealGrid,
  ScrollRevealSection,
} from '../../components/motion/MotionPrimitives';

const FEATURE_SECTIONS = [
  {
    id: 'accounting',
    title: 'Accounting & Finance',
    subtitle: 'Full double-entry foundation built for balance verification and traceability.',
    icon: BookOpen,
    workspaceBadge: 'Company ERP',
    items: [
      'Double-entry accounting',
      'Journal entries & immutable reversals',
      'General ledger',
      'Trial balance',
      'Balance sheet',
      'Chart of accounts',
      'Recurring automation',
    ],
  },
  {
    id: 'expenses',
    title: 'Expense Management',
    subtitle: 'Capture, categorize, attach receipts, and review approvals cleanly.',
    icon: Receipt,
    workspaceBadge: 'Personal & Company',
    items: [
      'Vendor expenses',
      'Employee expenses',
      'Salary expenses',
      'Multi-stage expense approvals',
      'Expense tracking & category filtering',
    ],
  },
  {
    id: 'invoices-payments',
    title: 'Invoices & Payments',
    subtitle: 'Manage payables, receivables, and payment status lifecycles end-to-end.',
    icon: CreditCard,
    workspaceBadge: 'Company ERP',
    items: [
      'Invoice management & PDF exports',
      'Payment recording with idempotency protection',
      'Payment tracking (Completed, Pending, Failed)',
      'Customer and vendor financial records',
    ],
  },
  {
    id: 'employees-payroll',
    title: 'Employee & Payroll',
    subtitle: 'Structured workforce records paired with controlled payroll runs.',
    icon: Users,
    workspaceBadge: 'Company ERP',
    items: [
      'Employee management & bulk Excel import',
      'Payroll run creation & approval processing',
      'Salary tracking & payslip access',
      'Employee-related expense reimbursements',
    ],
  },
  {
    id: 'budgets-reports',
    title: 'Budgets & Reports',
    subtitle: 'Monitor targets against actuals across personal and organizational workspaces.',
    icon: BarChart3,
    workspaceBadge: 'Personal & Company',
    items: [
      'Budget management & threshold alerts',
      'Income tracking',
      'Profit and loss statements',
      'Expense summaries',
      'GST and TDS tax reports',
      'Budget versus actual & cash flow reports',
    ],
  },
  {
    id: 'security-admin',
    title: 'Security & Administration',
    subtitle: 'Multi-tenant isolation with fine-grained role governance and audit trails.',
    icon: ShieldCheck,
    workspaceBadge: 'Platform & Company',
    items: [
      'Granular role-based permissions & custom roles',
      'Strict Personal and Company workspace isolation',
      'Immutable security, login, and role audit logs',
      'Company user management & session revocation',
      'Platform Super Admin organization management',
    ],
  },
];

const UPCOMING_ROADMAP = [
  {
    title: 'Advanced Financial Analytics',
    description: 'Deeper cohort margin analysis and multi-dimensional cash trend breakdowns.',
  },
  {
    title: 'Automated Bank Reconciliation',
    description: 'Guided matching between bank statements and posted ledger entries.',
  },
  {
    title: 'Financial Forecasting',
    description: 'Scenario modeling across expected inflows, recurring bills, and payroll commitments.',
  },
  {
    title: 'Advanced Business Intelligence',
    description: 'Configurable executive metric views across departments and entities.',
  },
  {
    title: 'Additional Integrations',
    description: 'Expanded third-party accounting, banking, and export connectors.',
  },
  {
    title: 'Enhanced Automation',
    description: 'Broader rule-driven approval routing and scheduled anomaly workflows.',
  },
];

export const FeaturesPage: React.FC = () => {
  usePageSeo({
    title: 'Features — Fincore ERP',
    description:
      'Explore Fincore ERP modules: double-entry accounting, expense approvals, invoices, payments, payroll, budgets, GST reports, and RBAC security.',
    path: '/features',
  });

  return (
    <div className="bg-slate-950">
      {/* Header */}
      <section className="border-b border-slate-800/80 bg-gradient-to-b from-slate-950 to-slate-900/70 py-14 sm:py-18">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="max-w-3xl space-y-4">
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-500/10 border border-emerald-500/30 text-emerald-300 text-xs font-semibold">
              <CheckCircle2 className="w-3.5 h-3.5" /> Available Platform Capabilities
            </span>
            <h1 className="text-3xl sm:text-4xl font-bold text-white tracking-tight">
              Built for Complete Financial Operations
            </h1>
            <p className="text-sm sm:text-base text-slate-300 leading-relaxed">
              Review every active module available across Fincore Personal and Company workspaces,
              alongside clearly labeled upcoming roadmap items.
            </p>
            <div className="flex flex-wrap gap-3 pt-1">
              <Link
                to="/register"
                className="btn-wave btn-wave-primary inline-flex items-center gap-2 h-10 px-5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs sm:text-sm font-semibold transition-colors"
              >
                Get Started <ArrowRight className="w-4 h-4" />
              </Link>
              <Link
                to="/pricing"
                className="inline-flex items-center gap-2 h-10 px-5 rounded-xl border border-slate-700 bg-slate-900 hover:bg-slate-800 text-slate-200 text-xs sm:text-sm font-semibold transition-colors"
              >
                Compare Plans
              </Link>
            </div>
          </div>
        </div>
      </section>

      {/* Active Implemented Modules */}
      <section className="py-16 border-b border-slate-800/80">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <ScrollRevealGrid className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {FEATURE_SECTIONS.map((sec) => {
              const Icon = sec.icon;
              return (
                <ScrollRevealCard
                  key={sec.id}
                  id={sec.id}
                  className="scroll-mt-20 p-6 rounded-2xl bg-slate-900/90 border border-slate-800 hover:border-emerald-500/40 transition-colors flex flex-col justify-between space-y-5"
                >
                  <div className="space-y-4">
                    <div className="flex items-start justify-between gap-3">
                      <div className="w-10 h-10 rounded-xl bg-emerald-500/12 border border-emerald-500/30 flex items-center justify-center text-emerald-400">
                        <Icon className="w-5 h-5" />
                      </div>
                      <span className="px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-sky-500/10 text-sky-300 border border-sky-500/25">
                        {sec.workspaceBadge}
                      </span>
                    </div>

                    <div>
                      <h2 className="text-lg font-bold text-white">{sec.title}</h2>
                      <p className="text-xs text-slate-400 mt-1 leading-relaxed">{sec.subtitle}</p>
                    </div>

                    <ul className="space-y-2 text-xs text-slate-300">
                      {sec.items.map((item) => (
                        <li key={item} className="flex items-start gap-2">
                          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0 mt-0.5" />
                          <span>{item}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                </ScrollRevealCard>
              );
            })}
          </ScrollRevealGrid>
        </div>
      </section>

      {/* Workspace Architecture & Quick Guide (Documentation Anchor) */}
      <section id="documentation" className="scroll-mt-20 py-14 border-b border-slate-800/80 bg-slate-900/30">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <ScrollRevealSection>
            <div className="rounded-2xl bg-slate-900 border border-slate-800 p-6 sm:p-8 grid grid-cols-1 lg:grid-cols-12 gap-6 items-center">
              <div className="lg:col-span-8 space-y-2">
                <p className="text-xs font-semibold uppercase tracking-wider text-sky-400">
                  Workspace Architecture Guide
                </p>
                <h2 className="text-xl font-bold text-white">
                  How Personal and Company workspaces stay isolated
                </h2>
                <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
                  Individual users receive an isolated Personal workspace restricted to personal
                  income, expenses, budgets, and reports. Business accounts provision an isolated
                  Company workspace with full double-entry accounting, payroll, vendor/invoice workflows,
                  and multi-role RBAC. Users belonging to both can switch securely between contexts
                  without merging financial records.
                </p>
              </div>
              <div className="lg:col-span-4 flex lg:justify-end">
                <Link
                  to="/pricing"
                  className="inline-flex items-center gap-2 h-10 px-5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-white text-xs font-semibold transition-colors"
                >
                  Explore Workspace Plans <ArrowRight className="w-4 h-4" />
                </Link>
              </div>
            </div>
          </ScrollRevealSection>
        </div>
      </section>

      {/* What's Coming Next */}
      <section id="coming-soon" className="scroll-mt-20 py-16">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <ScrollRevealSection className="max-w-2xl mb-10 space-y-2">
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-500/10 border border-amber-500/30 text-amber-300 text-xs font-semibold">
              <Sparkles className="w-3.5 h-3.5" /> Planned Product Roadmap
            </span>
            <h2 className="text-2xl sm:text-3xl font-bold text-white">What&apos;s Coming Next</h2>
            <p className="text-xs sm:text-sm text-slate-400 leading-relaxed">
              The capabilities below are planned future additions and are not yet active in the
              current platform release.
            </p>
          </ScrollRevealSection>

          <ScrollRevealGrid className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
            {UPCOMING_ROADMAP.map((item) => (
              <ScrollRevealCard
                key={item.title}
                hoverLift={3}
                className="p-5 rounded-2xl bg-slate-900/50 border border-dashed border-slate-700/80 hover:border-amber-500/40 transition-colors space-y-2.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-sm font-semibold text-slate-100">{item.title}</h3>
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-500/10 border border-amber-500/30 text-amber-300 text-[10px] font-semibold uppercase tracking-wide shrink-0">
                    <Clock className="w-3 h-3" /> Coming Soon
                  </span>
                </div>
                <p className="text-xs text-slate-400 leading-relaxed">{item.description}</p>
              </ScrollRevealCard>
            ))}
          </ScrollRevealGrid>
        </div>
      </section>
    </div>
  );
};
