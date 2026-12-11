import React from 'react';
import { Link } from 'react-router-dom';
import { AlertTriangle } from 'lucide-react';
import { usePageSeo } from '../../utils/seo';

const PlaceholderLegalBanner: React.FC = () => (
  <div className="p-4 rounded-xl bg-amber-950/35 border border-amber-800/60 text-xs text-amber-200 flex items-start gap-2.5">
    <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
    <span>
      <strong>Placeholder Document Notice:</strong> This structured template must be reviewed and
      completed with your organization&apos;s official legal entity details, governing jurisdiction,
      and counsel-approved terms before commercial launch.
    </span>
  </div>
);

export const PrivacyPolicyPage: React.FC = () => {
  usePageSeo({
    title: 'Privacy Policy — Fincore ERP',
    description: 'Fincore ERP Privacy Policy placeholder template covering account, workspace, and security data handling.',
    path: '/privacy',
  });

  return (
    <div className="bg-slate-950 py-14 sm:py-16">
      <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 space-y-6">
        <div>
          <span className="text-xs font-semibold uppercase tracking-wider text-emerald-400">
            Legal Documentation
          </span>
          <h1 className="text-3xl font-bold text-white mt-1">Privacy Policy</h1>
          <p className="text-xs text-slate-400 mt-1">Template Version • Replace Entity &amp; Contact Details Prior to Launch</p>
        </div>

        <PlaceholderLegalBanner />

        <div className="rounded-2xl bg-slate-900 border border-slate-800 p-6 sm:p-8 space-y-6 text-sm text-slate-300 leading-relaxed">
          <section className="space-y-2">
            <h2 className="text-base font-bold text-white">1. Account &amp; Workspace Information</h2>
            <p className="text-xs sm:text-sm text-slate-400">
              Fincore ERP processes account registration details (name, email address, hashed
              credentials or OAuth identifiers) and workspace records created inside Personal or
              Company workspaces.
            </p>
          </section>

          <section className="space-y-2">
            <h2 className="text-base font-bold text-white">2. Personal &amp; Company Isolation</h2>
            <p className="text-xs sm:text-sm text-slate-400">
              Personal workspace financial transactions, budgets, and reports are isolated from
              company organizations and are never shared with platform administrative directories.
            </p>
          </section>

          <section className="space-y-2">
            <h2 className="text-base font-bold text-white">3. Security &amp; Session Controls</h2>
            <p className="text-xs sm:text-sm text-slate-400">
              Passwords are stored using salted cryptographic hashing. Users can manage active
              sessions, optional device account memory, and uploaded profile or company images
              directly within Settings.
            </p>
          </section>

          <div className="pt-4 border-t border-slate-800 text-xs text-slate-400 flex flex-wrap gap-4">
            <Link to="/terms" className="text-emerald-400 hover:underline">
              View Terms of Service →
            </Link>
            <Link to="/contact" className="text-emerald-400 hover:underline">
              Contact Us →
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
};

export const TermsOfServicePage: React.FC = () => {
  usePageSeo({
    title: 'Terms of Service — Fincore ERP',
    description: 'Fincore ERP Terms of Service placeholder template covering workspace responsibilities, subscriptions, and acceptable use.',
    path: '/terms',
  });

  return (
    <div className="bg-slate-950 py-14 sm:py-16">
      <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 space-y-6">
        <div>
          <span className="text-xs font-semibold uppercase tracking-wider text-emerald-400">
            Legal Documentation
          </span>
          <h1 className="text-3xl font-bold text-white mt-1">Terms of Service</h1>
          <p className="text-xs text-slate-400 mt-1">Template Version • Replace Entity &amp; Jurisdiction Details Prior to Launch</p>
        </div>

        <PlaceholderLegalBanner />

        <div className="rounded-2xl bg-slate-900 border border-slate-800 p-6 sm:p-8 space-y-6 text-sm text-slate-300 leading-relaxed">
          <section className="space-y-2">
            <h2 className="text-base font-bold text-white">1. Authorized Workspace Access</h2>
            <p className="text-xs sm:text-sm text-slate-400">
              Users are responsible for maintaining credential confidentiality and assigning
              appropriate RBAC roles within their authorized organizations.
            </p>
          </section>

          <section className="space-y-2">
            <h2 className="text-base font-bold text-white">2. Subscription &amp; Plan Limits</h2>
            <p className="text-xs sm:text-sm text-slate-400">
              Workspace access and seat, employee, transaction, and storage quotas follow the active
              SubscriptionPlan configured for each Personal or Business workspace.
            </p>
          </section>

          <section className="space-y-2">
            <h2 className="text-base font-bold text-white">3. Data Ownership &amp; Integrity</h2>
            <p className="text-xs sm:text-sm text-slate-400">
              Organizations and Personal workspace owners retain ownership of their entered
              accounting, invoice, expense, and payroll records.
            </p>
          </section>

          <div className="pt-4 border-t border-slate-800 text-xs text-slate-400 flex flex-wrap gap-4">
            <Link to="/privacy" className="text-emerald-400 hover:underline">
              View Privacy Policy →
            </Link>
            <Link to="/pricing" className="text-emerald-400 hover:underline">
              View Subscription Plans →
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
};
