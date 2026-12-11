import React from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, BookOpen, Building2, Layers, ShieldCheck } from 'lucide-react';
import { usePageSeo } from '../../utils/seo';
import {
  ScrollRevealCard,
  ScrollRevealGrid,
  ScrollRevealSection,
} from '../../components/motion/MotionPrimitives';

const ARCHITECTURAL_PILLARS = [
  {
    title: 'Double-Entry Ledger Accuracy',
    description:
      'Journal postings enforce balanced debits and credits backed by Decimal128 financial precision and immutable reversals.',
    icon: BookOpen,
  },
  {
    title: 'Tenant & Personal Workspace Isolation',
    description:
      'Personal workspaces remain private to their owners, while companies operate with strict organization-scoped boundaries.',
    icon: ShieldCheck,
  },
  {
    title: 'Granular RBAC & Auditability',
    description:
      'Platform Super Admin, Company Super Admin, Managers, Accountants, HR, Employees, and Auditors receive strictly scoped permissions.',
    icon: Layers,
  },
  {
    title: 'Dual Personal & Company Architecture',
    description:
      'Individuals and organizations run inside one shared SaaS foundation with independent dashboards, reports, and limits.',
    icon: Building2,
  },
];

export const AboutPage: React.FC = () => {
  usePageSeo({
    title: 'About Us — Fincore ERP',
    description:
      'Learn about Fincore ERP’s mission to unify personal finance and multi-tenant enterprise accounting, payroll, and governance.',
    path: '/about',
  });

  return (
    <div className="bg-slate-950">
      <section className="border-b border-slate-800/80 bg-gradient-to-b from-slate-950 to-slate-900/70 py-14 sm:py-18">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 space-y-5">
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-sky-500/10 border border-sky-500/30 text-sky-300 text-xs font-semibold">
            About Fincore ERP
          </span>
          <h1 className="text-3xl sm:text-4xl font-bold text-white tracking-tight">
            Built to Unify Financial Operations Without Compromising Control
          </h1>
          <p className="text-sm sm:text-base text-slate-300 leading-relaxed">
            Fincore ERP brings together personal finance management and enterprise multi-company
            accounting, payroll, approvals, and compliance reporting inside a single structured
            platform.
          </p>
        </div>
      </section>

      <section className="py-16 border-b border-slate-800/80">
        <ScrollRevealGrid className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 grid grid-cols-1 md:grid-cols-2 gap-6">
          {ARCHITECTURAL_PILLARS.map((pillar) => {
            const Icon = pillar.icon;
            return (
              <ScrollRevealCard
                key={pillar.title}
                hoverLift={4}
                className="p-6 rounded-2xl bg-slate-900/85 border border-slate-800 hover:border-emerald-500/40 transition-colors space-y-3"
              >
                <div className="w-10 h-10 rounded-xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-400 flex items-center justify-center">
                  <Icon className="w-5 h-5" />
                </div>
                <h2 className="text-base font-bold text-white">{pillar.title}</h2>
                <p className="text-xs sm:text-sm text-slate-400 leading-relaxed">
                  {pillar.description}
                </p>
              </ScrollRevealCard>
            );
          })}
        </ScrollRevealGrid>
      </section>

      <section className="py-14">
        <ScrollRevealSection className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex flex-col sm:flex-row items-center justify-between gap-4 rounded-2xl bg-slate-900 border border-slate-800 p-6 sm:p-8">
          <div>
            <h2 className="text-lg font-bold text-white">Ready to explore Fincore ERP?</h2>
            <p className="text-xs text-slate-400 mt-1">
              Review live subscription plans or register your Personal or Business workspace.
            </p>
          </div>
          <div className="flex flex-wrap gap-3 shrink-0">
            <Link
              to="/pricing"
              className="px-4 py-2.5 rounded-xl border border-slate-700 text-xs font-semibold text-slate-200 hover:bg-slate-800"
            >
              View Pricing
            </Link>
            <Link
              to="/register"
              className="btn-wave btn-wave-primary inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold"
            >
              Get Started <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>
          </div>
        </ScrollRevealSection>
      </section>
    </div>
  );
};
