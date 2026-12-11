import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { motion, useReducedMotion } from 'framer-motion';
import {
  AlertCircle,
  ArrowRight,
  Building2,
  Check,
  Database,
  RefreshCw,
  ShieldCheck,
  User,
  Users,
} from 'lucide-react';
import { subscriptionService } from '../../api/services';
import { extractErrorMessage } from '../../api/client';
import { useAuth } from '../../context/AuthContext';
import { AccountType, PublicSubscriptionPlanSummary } from '../../types';
import { usePageSeo } from '../../utils/seo';
import {
  ScrollRevealCard,
  ScrollRevealGrid,
  ScrollRevealSection,
} from '../../components/motion/MotionPrimitives';

function formatLimitValue(val: number | null | undefined, suffix = ''): string {
  if (val === null || val === undefined) return 'Unlimited';
  return `${val.toLocaleString()}${suffix}`;
}

function formatPlanPriceLabel(
  plan: PublicSubscriptionPlanSummary,
  billingCycle: 'monthly' | 'yearly'
): { primary: string; period: string | null } {
  const { pricing } = plan;
  if (!pricing?.isConfigured) {
    return { primary: 'Configured on Setup', period: null };
  }
  if (pricing.isFree) {
    return { primary: 'Free', period: pricing.billingPeriod ? `/${pricing.billingPeriod}` : null };
  }
  const chosenAmount =
    billingCycle === 'yearly'
      ? pricing.yearlyPrice ?? pricing.price ?? pricing.monthlyPrice
      : pricing.monthlyPrice ?? pricing.price ?? pricing.yearlyPrice;

  if (chosenAmount === null || chosenAmount === undefined) {
    return { primary: 'Configured on Setup', period: null };
  }

  const currency = pricing.currency || '';
  const formattedNumber = chosenAmount.toLocaleString();
  const displayPeriod =
    billingCycle === 'yearly' && pricing.yearlyPrice !== null
      ? '/year'
      : billingCycle === 'monthly' && pricing.monthlyPrice !== null
        ? '/month'
        : pricing.billingPeriod
          ? `/${pricing.billingPeriod}`
          : null;

  return {
    primary: currency ? `${currency} ${formattedNumber}` : formattedNumber,
    period: displayPeriod,
  };
}

export const PricingPage: React.FC = () => {
  const { isAuthenticated } = useAuth();
  const reduced = useReducedMotion();
  const [workspaceType, setWorkspaceType] = useState<AccountType>('business');
  const [billingCycle, setBillingCycle] = useState<'monthly' | 'yearly'>('monthly');
  const [plans, setPlans] = useState<PublicSubscriptionPlanSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  usePageSeo({
    title: 'Pricing & Plans — Fincore ERP',
    description:
      'Compare live Personal and Business subscription plans in Fincore ERP with workspace user, employee, and transaction limits.',
    path: '/pricing',
  });

  const loadPlans = useCallback(async (type: AccountType) => {
    setLoading(true);
    setError(null);
    try {
      const resp = await subscriptionService.listPublicPlans(type);
      const list = Array.isArray(resp.data?.data) ? (resp.data.data as PublicSubscriptionPlanSummary[]) : [];
      setPlans(list);
    } catch (err) {
      setError(extractErrorMessage(err, 'Unable to load subscription plans right now.'));
      setPlans([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadPlans(workspaceType);
  }, [workspaceType, loadPlans]);

  const supportsIntervalToggle = useMemo(
    () =>
      plans.some(
        (p) =>
          p.pricing?.isConfigured &&
          !p.pricing.isFree &&
          p.pricing.monthlyPrice !== null &&
          p.pricing.yearlyPrice !== null
      ),
    [plans]
  );

  return (
    <div className="bg-slate-950 min-h-[70vh]">
      <section className="border-b border-slate-800/80 bg-gradient-to-b from-slate-950 to-slate-900/70 py-14 sm:py-16">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 text-center space-y-5">
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-500/10 border border-emerald-500/30 text-emerald-300 text-xs font-semibold">
            Workspace Subscription Plans
          </span>
          <h1 className="text-3xl sm:text-4xl font-bold text-white tracking-tight">
            Plans Tailored to Personal &amp; Business Workspaces
          </h1>
          <p className="text-sm text-slate-300 max-w-2xl mx-auto">
            Select your workspace type to view live active plans from Fincore&apos;s subscription
            catalog.
          </p>

          {/* Workspace Selector */}
          <div className="flex flex-col sm:flex-row items-center justify-center gap-3 pt-2">
            <div
              role="tablist"
              aria-label="Pricing workspace type"
              className="inline-flex p-1 rounded-2xl bg-slate-900 border border-slate-800"
            >
              <button
                type="button"
                role="tab"
                aria-selected={workspaceType === 'individual'}
                onClick={() => setWorkspaceType('individual')}
                className={`relative px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold inline-flex items-center gap-2 transition-colors ${
                  workspaceType === 'individual' ? 'text-white' : 'text-slate-300 hover:text-white'
                }`}
              >
                {workspaceType === 'individual' && (
                  <motion.span
                    layoutId={reduced ? undefined : 'pricing-workspace-tab'}
                    transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                    className="absolute inset-0 rounded-xl bg-emerald-600 shadow-sm"
                  />
                )}
                <span className="relative z-10 inline-flex items-center gap-2">
                  <User className="w-4 h-4" /> Personal
                </span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={workspaceType === 'business'}
                onClick={() => setWorkspaceType('business')}
                className={`relative px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold inline-flex items-center gap-2 transition-colors ${
                  workspaceType === 'business' ? 'text-white' : 'text-slate-300 hover:text-white'
                }`}
              >
                {workspaceType === 'business' && (
                  <motion.span
                    layoutId={reduced ? undefined : 'pricing-workspace-tab'}
                    transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                    className="absolute inset-0 rounded-xl bg-emerald-600 shadow-sm"
                  />
                )}
                <span className="relative z-10 inline-flex items-center gap-2">
                  <Building2 className="w-4 h-4" /> Business
                </span>
              </button>
            </div>

            {supportsIntervalToggle && (
              <div
                role="group"
                aria-label="Billing period"
                className="inline-flex p-1 rounded-xl bg-slate-900 border border-slate-800 text-xs"
              >
                <button
                  type="button"
                  onClick={() => setBillingCycle('monthly')}
                  className={`px-3 py-1.5 rounded-lg font-semibold transition-colors ${
                    billingCycle === 'monthly'
                      ? 'bg-sky-500/20 text-sky-300 border border-sky-500/40'
                      : 'text-slate-400 hover:text-white border border-transparent'
                  }`}
                >
                  Monthly
                </button>
                <button
                  type="button"
                  onClick={() => setBillingCycle('yearly')}
                  className={`px-3 py-1.5 rounded-lg font-semibold transition-colors ${
                    billingCycle === 'yearly'
                      ? 'bg-sky-500/20 text-sky-300 border border-sky-500/40'
                      : 'text-slate-400 hover:text-white border border-transparent'
                  }`}
                >
                  Yearly
                </button>
              </div>
            )}
          </div>
        </div>
      </section>

      <section className="py-14">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-12">
          {loading && (
            <div
              aria-label="Loading subscription plans"
              className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6"
            >
              {[1, 2, 3].map((n) => (
                <div
                  key={n}
                  className="h-96 rounded-2xl bg-slate-900/70 border border-slate-800 animate-pulse p-6"
                />
              ))}
            </div>
          )}

          {!loading && error && (
            <div
              role="alert"
              className="max-w-xl mx-auto rounded-2xl bg-rose-950/40 border border-rose-800 p-6 text-center space-y-3"
            >
              <AlertCircle className="w-7 h-7 text-rose-400 mx-auto" />
              <h2 className="text-sm font-semibold text-white">Unable to Load Live Plans</h2>
              <p className="text-xs text-rose-200">{error}</p>
              <button
                type="button"
                onClick={() => loadPlans(workspaceType)}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-slate-900 border border-slate-700 text-xs font-semibold text-white hover:bg-slate-800"
              >
                <RefreshCw className="w-3.5 h-3.5" /> Retry
              </button>
            </div>
          )}

          {!loading && !error && plans.length === 0 && (
            <div className="max-w-xl mx-auto rounded-2xl bg-slate-900 border border-slate-800 p-8 text-center space-y-4">
              <Database className="w-8 h-8 text-emerald-400 mx-auto" />
              <h2 className="text-base font-bold text-white">
                No Active {workspaceType === 'individual' ? 'Personal' : 'Business'} Plans Published Yet
              </h2>
              <p className="text-xs text-slate-400 leading-relaxed">
                Public subscription catalog plans have not been activated in the database yet. You
                can still create an account using the default workspace setup or reach out to our
                team.
              </p>
              <div className="flex flex-wrap justify-center gap-3 pt-1">
                <Link
                  to={`/register?accountType=${workspaceType}`}
                  className="inline-flex items-center gap-1.5 h-10 px-5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold"
                >
                  Get Started <ArrowRight className="w-3.5 h-3.5" />
                </Link>
                <Link
                  to="/contact"
                  className="inline-flex items-center h-10 px-5 rounded-xl border border-slate-700 text-slate-200 text-xs font-semibold hover:bg-slate-800"
                >
                  Contact Us
                </Link>
              </div>
            </div>
          )}

          {!loading && !error && plans.length > 0 && (
            <>
              <ScrollRevealGrid
                key={workspaceType}
                className={`grid grid-cols-1 md:grid-cols-2 ${
                  plans.length >= 3 ? 'lg:grid-cols-3' : 'lg:max-w-4xl lg:mx-auto'
                } gap-6`}
              >
                {plans.map((plan) => {
                  const priceDisplay = formatPlanPriceLabel(plan, billingCycle);
                  const isPaidConfigured =
                    plan.pricing?.isConfigured && !plan.pricing?.isFree;
                  const ctaLabel = isAuthenticated
                    ? 'Manage Workspace Plan'
                    : isPaidConfigured
                      ? 'Start Subscription'
                      : 'Get Started';
                  const ctaTo = isAuthenticated
                    ? '/settings'
                    : `/register?accountType=${plan.workspaceType}&plan=${encodeURIComponent(
                        plan.code
                      )}`;

                  return (
                    <ScrollRevealCard
                      key={plan.id || plan.code}
                      hoverLift={4}
                      className={`rounded-2xl p-6 flex flex-col justify-between transition-colors ${
                        plan.recommended
                          ? 'bg-gradient-to-b from-slate-900 via-slate-900 to-emerald-950/25 border-2 border-emerald-500/70 shadow-xl shadow-emerald-950/20'
                          : 'bg-slate-900/90 border border-slate-800 hover:border-slate-700'
                      }`}
                    >
                      <div className="space-y-5">
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-semibold uppercase tracking-wider bg-slate-800 text-slate-300 border border-slate-700">
                              {plan.workspaceType === 'individual' ? 'Personal' : 'Business'}
                            </span>
                            <h2 className="text-lg font-bold text-white mt-2">{plan.name}</h2>
                          </div>
                          {plan.recommended && (
                            <span className="px-2.5 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-500/40 text-emerald-300 text-[10px] font-bold uppercase tracking-wide shrink-0">
                              Recommended
                            </span>
                          )}
                        </div>

                        {plan.description && (
                          <p className="text-xs text-slate-400 leading-relaxed">{plan.description}</p>
                        )}

                        <div className="py-3 border-y border-slate-800">
                          <div className="flex items-baseline gap-1.5">
                            <span className="text-2xl font-bold text-white">
                              {priceDisplay.primary}
                            </span>
                            {priceDisplay.period && (
                              <span className="text-xs text-slate-400">{priceDisplay.period}</span>
                            )}
                          </div>
                        </div>

                        {/* Usage Limits */}
                        <div className="grid grid-cols-2 gap-2 text-[11px]">
                          <div className="p-2.5 rounded-xl bg-slate-950/80 border border-slate-800/80">
                            <span className="text-slate-400 block">Users / Seats</span>
                            <span className="font-semibold text-white">
                              {formatLimitValue(plan.limits.maxUsers)}
                            </span>
                          </div>
                          {plan.workspaceType === 'business' && (
                            <div className="p-2.5 rounded-xl bg-slate-950/80 border border-slate-800/80">
                              <span className="text-slate-400 block">Employees</span>
                              <span className="font-semibold text-white">
                                {formatLimitValue(plan.limits.maxEmployees)}
                              </span>
                            </div>
                          )}
                          <div className="p-2.5 rounded-xl bg-slate-950/80 border border-slate-800/80">
                            <span className="text-slate-400 block">Monthly Txns</span>
                            <span className="font-semibold text-white">
                              {formatLimitValue(plan.limits.maxMonthlyTransactions)}
                            </span>
                          </div>
                          <div className="p-2.5 rounded-xl bg-slate-950/80 border border-slate-800/80">
                            <span className="text-slate-400 block">Storage</span>
                            <span className="font-semibold text-white">
                              {plan.limits.storageQuotaMb} MB
                            </span>
                          </div>
                        </div>

                        {/* Features */}
                        {plan.features.length > 0 && (
                          <ul className="space-y-2 text-xs text-slate-300">
                            {plan.features.map((feat) => (
                              <li key={feat} className="flex items-start gap-2">
                                <Check className="w-3.5 h-3.5 text-emerald-400 shrink-0 mt-0.5" />
                                <span>{feat}</span>
                              </li>
                            ))}
                          </ul>
                        )}
                      </div>

                      <div className="pt-6 mt-6 border-t border-slate-800 space-y-2">
                        <Link
                          to={ctaTo}
                          className={`btn-wave w-full h-10 rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors ${
                            plan.recommended
                              ? 'btn-wave-primary bg-emerald-600 hover:bg-emerald-500 text-white'
                              : 'btn-wave-secondary bg-slate-800 hover:bg-slate-700 text-white border border-slate-700'
                          }`}
                        >
                          {ctaLabel} <ArrowRight className="w-3.5 h-3.5" />
                        </Link>
                        {!isAuthenticated && (
                          <p className="text-[11px] text-center text-slate-500">
                            Already have an account?{' '}
                            <Link to="/login" className="text-emerald-400 hover:underline">
                              Sign In
                            </Link>
                          </p>
                        )}
                      </div>
                    </ScrollRevealCard>
                  );
                })}
              </ScrollRevealGrid>

              {/* Dynamic Feature Comparison Table */}
              <ScrollRevealSection>
                <div className="rounded-2xl bg-slate-900/90 border border-slate-800 overflow-hidden">
                <div className="px-6 py-4 border-b border-slate-800 flex items-center justify-between">
                  <h2 className="text-sm font-bold text-white flex items-center gap-2">
                    <Users className="w-4 h-4 text-emerald-400" />
                    {workspaceType === 'individual' ? 'Personal' : 'Business'} Plan Capability
                    Comparison
                  </h2>
                  <span className="text-[11px] text-slate-400 flex items-center gap-1">
                    <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" /> Live from Subscription
                    Catalog
                  </span>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-xs text-left">
                    <thead className="bg-slate-950/70 text-slate-400 border-b border-slate-800">
                      <tr>
                        <th className="py-3 px-4 font-semibold">Capability / Limit</th>
                        {plans.map((p) => (
                          <th key={p.code} className="py-3 px-4 font-semibold text-white">
                            {p.name}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-800/80 text-slate-300">
                      <tr>
                        <td className="py-3 px-4 font-medium">Maximum Users</td>
                        {plans.map((p) => (
                          <td key={p.code} className="py-3 px-4">
                            {formatLimitValue(p.limits.maxUsers)}
                          </td>
                        ))}
                      </tr>
                      {workspaceType === 'business' && (
                        <tr>
                          <td className="py-3 px-4 font-medium">Maximum Employees</td>
                          {plans.map((p) => (
                            <td key={p.code} className="py-3 px-4">
                              {formatLimitValue(p.limits.maxEmployees)}
                            </td>
                          ))}
                        </tr>
                      )}
                      <tr>
                        <td className="py-3 px-4 font-medium">Monthly Transactions</td>
                        {plans.map((p) => (
                          <td key={p.code} className="py-3 px-4">
                            {formatLimitValue(p.limits.maxMonthlyTransactions)}
                          </td>
                        ))}
                      </tr>
                      <tr>
                        <td className="py-3 px-4 font-medium">Custom RBAC Roles</td>
                        {plans.map((p) => (
                          <td key={p.code} className="py-3 px-4">
                            {p.rbacFeatures.customRoles ? 'Included' : '—'}
                          </td>
                        ))}
                      </tr>
                      <tr>
                        <td className="py-3 px-4 font-medium">Audit Logs</td>
                        {plans.map((p) => (
                          <td key={p.code} className="py-3 px-4">
                            {p.rbacFeatures.auditLogs ? 'Included' : '—'}
                          </td>
                        ))}
                      </tr>
                      <tr>
                        <td className="py-3 px-4 font-medium">Multi-Stage Approvals</td>
                        {plans.map((p) => (
                          <td key={p.code} className="py-3 px-4">
                            {p.rbacFeatures.multiStageApprovals ? 'Included' : '—'}
                          </td>
                        ))}
                      </tr>
                      <tr>
                        <td className="py-3 px-4 font-medium">Advanced Reporting</td>
                        {plans.map((p) => (
                          <td key={p.code} className="py-3 px-4">
                            {p.rbacFeatures.advancedReporting ? 'Included' : '—'}
                          </td>
                        ))}
                      </tr>
                    </tbody>
                  </table>
                </div>
              </div>
              </ScrollRevealSection>
            </>
          )}
        </div>
      </section>
    </div>
  );
};
