import React, { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { motion, useReducedMotion } from 'framer-motion';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
} from 'recharts';
import {
  AlertTriangle,
  Percent,
  PiggyBank,
  PieChart as PieIcon,
  Plus,
  RefreshCw,
  Sparkles,
  TrendingDown,
  TrendingUp,
  User as UserIcon,
  Wallet,
} from 'lucide-react';
import { ResolvedSubscriptionSummary } from '../../types';
import { formatCurrency, formatDate } from '../../utils/format';
import { StatusBadge } from '../ui/StatusBadge';
import { EmptyState } from '../ui/EmptyState';
import { ErrorStateBanner } from '../ui/ErrorPages';
import {
  AnimatedCard,
  AnimatedNumber,
  AnimatedPage,
  HoverSlideLink,
  staggerContainer,
} from '../motion/MotionPrimitives';
import {
  formatCompactCurrency,
  IncomeVsExpensesTooltip,
  ProfitTrendTooltip,
} from '../charts/ChartTooltip';
import {
  InteractiveDoughnutChart,
  type DoughnutSegmentDatum,
} from '../charts/InteractiveDoughnutChart';

interface PersonalDashboardSummary {
  kpis: {
    totalExpenses: number;
    monthlyExpenses: number;
    yearlyExpenses: number;
    totalIncome: number;
    netProfitLoss: number;
  };
  cashFlow: {
    inflow: number;
    outflow: number;
    netCashFlow: number;
  };
  categoryBreakdown: Array<{ category: string; amount: number }>;
  monthlyTrend: Array<{ name: string; income: number; expenses: number; netProfit: number }>;
  recentTransactions: Array<{
    id: string;
    reference: string;
    type: string;
    subType: string;
    party: string;
    category: string;
    amount: number;
    date: string;
    approvalStatus: string;
  }>;
}

interface PersonalBudgetItem {
  _id: string;
  name: string;
  category: string;
  allocatedAmount: number;
  actualAmount: number;
  utilizationPercent: number;
  isOverBudget: boolean;
  isNearThreshold: boolean;
}

interface PersonalDashboardViewProps {
  userName?: string;
  workspaceName: string;
  currency: string;
  greeting: string;
  year: number;
  month: string;
  startDate: string;
  endDate: string;
  onYearChange: (y: number) => void;
  onMonthChange: (m: string) => void;
  onStartDateChange: (d: string) => void;
  onEndDateChange: (d: string) => void;
  onRefresh: () => void;
  loading: boolean;
  error: string;
  data: PersonalDashboardSummary | null;
  budgets: PersonalBudgetItem[];
  budgetUtilization: number;
  categorySegments: DoughnutSegmentDatum[];
  totalCategorySpend: number;
  forecast: Array<{ month: string; predictedAmount: number }>;
  subscription?: ResolvedSubscriptionSummary | null;
  canCreateExpense: boolean;
  canCreateIncome: boolean;
  aiQuestion: string;
  aiAnswer: string;
  aiLoading: boolean;
  onAiQuestionChange: (v: string) => void;
  onAskAi: (e: React.FormEvent) => void;
}

export const PersonalDashboardView: React.FC<PersonalDashboardViewProps> = ({
  userName,
  workspaceName,
  currency,
  greeting,
  year,
  month,
  startDate,
  endDate,
  onYearChange,
  onMonthChange,
  onStartDateChange,
  onEndDateChange,
  onRefresh,
  loading,
  error,
  data,
  budgets,
  budgetUtilization,
  categorySegments,
  totalCategorySpend,
  forecast,
  subscription,
  canCreateExpense,
  canCreateIncome,
  aiQuestion,
  aiAnswer,
  aiLoading,
  onAiQuestionChange,
  onAskAi,
}) => {
  const reduced = useReducedMotion();
  const kpis = data?.kpis;

  const netSavings = kpis?.netProfitLoss || 0;
  const savingsRate = useMemo(() => {
    if (!kpis || kpis.totalIncome <= 0) return 0;
    return Number(((netSavings / kpis.totalIncome) * 100).toFixed(1));
  }, [kpis, netSavings]);

  return (
    <AnimatedPage className="space-y-6">
      {/* Personal Header */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 mb-1">
            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300 text-[11px] font-semibold">
              <UserIcon className="w-3 h-3" />
              Personal Finance Workspace
            </span>
            <span className="text-xs font-medium text-slate-400">
              {new Intl.DateTimeFormat('en-IN', {
                weekday: 'short',
                day: 'numeric',
                month: 'short',
                year: 'numeric',
              }).format(new Date())}
            </span>
          </div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white tracking-tight">
            {greeting}, {userName?.split(' ')[0] || 'there'}
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Personal income, expenses, budgets &amp; savings for <strong>{workspaceName}</strong>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Fiscal Year"
            value={year}
            onChange={(e) => onYearChange(Number(e.target.value))}
            className="h-9 px-3 text-xs font-medium rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
          >
            {[0, 1, 2, 3].map((offset) => {
              const y = new Date().getFullYear() - offset;
              return (
                <option key={y} value={y}>
                  FY {y}
                </option>
              );
            })}
          </select>

          <select
            aria-label="Month Filter"
            value={month}
            onChange={(e) => onMonthChange(e.target.value)}
            className="h-9 px-3 text-xs font-medium rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
          >
            <option value="">All Months</option>
            {['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'].map(
              (m, i) => (
                <option key={m} value={i + 1}>
                  {m}
                </option>
              )
            )}
          </select>

          <input
            type="date"
            aria-label="Start Date"
            value={startDate}
            onChange={(e) => onStartDateChange(e.target.value)}
            className="h-9 px-2.5 text-xs rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
          />
          <input
            type="date"
            aria-label="End Date"
            value={endDate}
            onChange={(e) => onEndDateChange(e.target.value)}
            className="h-9 px-2.5 text-xs rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
          />

          {canCreateIncome && (
            <Link
              to="/budgets"
              className="btn-wave btn-wave-secondary inline-flex items-center gap-1 h-9 px-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs font-semibold"
            >
              <Plus className="w-3.5 h-3.5 text-emerald-600" />
              <span>Income</span>
            </Link>
          )}

          {canCreateExpense && (
            <Link
              to="/expenses?action=new"
              className="btn-wave btn-wave-primary group inline-flex items-center gap-1 h-9 px-3 rounded-xl bg-emerald-600 text-white text-xs font-semibold transition-colors"
            >
              <Plus className="w-3.5 h-3.5" />
              <span className="hover-slide-text">Add Expense</span>
            </Link>
          )}

          <button
            type="button"
            onClick={onRefresh}
            aria-label="Refresh personal dashboard"
            className="btn-wave btn-wave-secondary h-9 w-9 flex items-center justify-center rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 transition-colors"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin text-emerald-600' : ''}`} />
          </button>
        </div>
      </div>

      {subscription && (subscription.isWriteBlocked || subscription.isExpiringSoon) && (
        <div
          className={`p-3.5 rounded-2xl border text-xs flex items-center justify-between gap-3 ${
            subscription.isWriteBlocked
              ? 'bg-rose-50 dark:bg-rose-950/40 border-rose-200 dark:border-rose-800 text-rose-800 dark:text-rose-200'
              : 'bg-amber-50 dark:bg-amber-950/40 border-amber-200 dark:border-amber-800 text-amber-800 dark:text-amber-200'
          }`}
        >
          <div className="flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>
              {subscription.isWriteBlocked
                ? `Your ${subscription.planName} subscription is ${subscription.effectiveStatus}. Existing personal records remain read-only.`
                : `Your ${subscription.planName} plan expires in ${subscription.daysRemaining} day(s).`}
            </span>
          </div>
          <HoverSlideLink to="/settings" className="font-semibold underline shrink-0">
            View Plan
          </HoverSlideLink>
        </div>
      )}

      {error && <ErrorStateBanner message={error} onRetry={onRefresh} />}

      {/* 6 Dedicated Personal Finance KPI Cards */}
      {kpis && (
        <motion.div
          variants={staggerContainer}
          initial="initial"
          animate="animate"
          className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4"
        >
          <PersonalKpiCard
            title="Personal Income"
            numericValue={kpis.totalIncome}
            formatter={(v) => formatCurrency(v, currency)}
            subtitle="Salary, freelance & personal inflows"
            icon={TrendingUp}
            tone="emerald"
          />
          <PersonalKpiCard
            title="Personal Expenses"
            numericValue={kpis.totalExpenses}
            formatter={(v) => formatCurrency(v, currency)}
            subtitle={`This month: ${formatCurrency(kpis.monthlyExpenses, currency)}`}
            icon={TrendingDown}
            tone="rose"
          />
          <PersonalKpiCard
            title="Net Savings"
            numericValue={netSavings}
            formatter={(v) => formatCurrency(v, currency)}
            subtitle={`Cash flow: ${formatCurrency(data?.cashFlow.netCashFlow || netSavings, currency)}`}
            icon={PiggyBank}
            tone={netSavings >= 0 ? 'emerald' : 'rose'}
          />
          <PersonalKpiCard
            title="Savings Rate"
            numericValue={savingsRate}
            formatter={(v) => `${v.toFixed(1)}%`}
            subtitle={kpis.totalIncome > 0 ? 'Share of income retained' : 'Add income to compute rate'}
            icon={Percent}
            tone={savingsRate >= 20 ? 'emerald' : 'amber'}
          />
          <PersonalKpiCard
            title="Monthly Spend"
            numericValue={kpis.monthlyExpenses}
            formatter={(v) => formatCurrency(v, currency)}
            subtitle={`Yearly spend: ${formatCurrency(kpis.yearlyExpenses, currency)}`}
            icon={Wallet}
            tone="indigo"
          />
          <PersonalKpiCard
            title="Budget Utilization"
            numericValue={budgetUtilization}
            formatter={(v) => `${v.toFixed(1)}%`}
            subtitle={`${budgets.length} personal budget(s) configured`}
            icon={PieIcon}
            tone={budgetUtilization > 90 ? 'rose' : 'indigo'}
          />
        </motion.div>
      )}

      {/* Charts Row: Personal Cash-Flow & Spending Categories */}
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
        <AnimatedCard hoverable className="xl:col-span-2 p-5">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                Income vs Personal Spending ({year})
              </h2>
              <p className="text-[11px] text-slate-500">Monthly cash-flow balance</p>
            </div>
          </div>
          <div className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data?.monthlyTrend || []} barGap={4}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                <XAxis dataKey="name" tick={{ fontSize: 11, fill: '#64748b' }} axisLine={false} tickLine={false} />
                <YAxis
                  width={56}
                  tickFormatter={(v) => formatCompactCurrency(Number(v), currency)}
                  tick={{ fontSize: 11, fill: '#64748b' }}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip
                  cursor={{ fill: 'rgba(148, 163, 184, 0.12)', radius: 6 }}
                  allowEscapeViewBox={{ x: false, y: false }}
                  content={<IncomeVsExpensesTooltip currency={currency} />}
                />
                <Legend wrapperStyle={{ fontSize: 11, paddingTop: 8 }} />
                <Bar dataKey="income" name="Income" fill="#059669" radius={[5, 5, 0, 0]} isAnimationActive={!reduced} />
                <Bar dataKey="expenses" name="Expenses" fill="#f43f5e" radius={[5, 5, 0, 0]} isAnimationActive={!reduced} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </AnimatedCard>

        <AnimatedCard hoverable className="p-5 flex flex-col">
          <div className="mb-3">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
              Spending Categories
            </h2>
            <p className="text-[11px] text-slate-500">Where your personal budget goes</p>
          </div>
          {categorySegments.length ? (
            <InteractiveDoughnutChart
              ariaLabel="Personal Spending Categories Doughnut Chart"
              segments={categorySegments}
              centerLabel="Total Spend"
              centerValue={formatCompactCurrency(totalCategorySpend, currency)}
              innerRadius={56}
              outerRadius={82}
              chartHeightClass="h-52"
            />
          ) : (
            <div className="h-72 flex items-center justify-center">
              <EmptyState
                icon={PieIcon}
                title="No personal expenses yet"
                description="Log personal expenses to see category distribution."
              />
            </div>
          )}
        </AnimatedCard>
      </div>

      {/* Savings Trend & Monthly Budgets */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <AnimatedCard hoverable className="p-5">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-white mb-0.5">
            Personal Net Savings Trend
          </h2>
          <p className="text-[11px] text-slate-500 mb-3">Monthly surplus or deficit</p>
          <div className="h-60">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={data?.monthlyTrend || []}>
                <defs>
                  <linearGradient id="personalSavingsGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#059669" stopOpacity={0.26} />
                    <stop offset="95%" stopColor="#059669" stopOpacity={0.01} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                <XAxis dataKey="name" tick={{ fontSize: 10, fill: '#64748b' }} axisLine={false} tickLine={false} />
                <YAxis
                  width={50}
                  tickFormatter={(v) => formatCompactCurrency(Number(v), currency)}
                  tick={{ fontSize: 10, fill: '#64748b' }}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip content={<ProfitTrendTooltip currency={currency} />} />
                <Area
                  type="monotone"
                  dataKey="netProfit"
                  name="Net Savings"
                  stroke="#059669"
                  strokeWidth={2.25}
                  fill="url(#personalSavingsGrad)"
                  isAnimationActive={!reduced}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </AnimatedCard>

        <AnimatedCard hoverable className="p-5 space-y-3">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                Monthly Budgets Tracker
              </h2>
              <p className="text-[11px] text-slate-500">Allocated vs spent by category</p>
            </div>
            <HoverSlideLink to="/budgets" className="text-xs font-medium text-emerald-600">
              Manage budgets
            </HoverSlideLink>
          </div>
          {budgets.length === 0 ? (
            <div className="h-52 flex items-center justify-center">
              <EmptyState
                icon={PiggyBank}
                title={`No budgets for ${year}`}
                description="Set monthly spending targets on the Budgets & Income page."
              />
            </div>
          ) : (
            <div className="space-y-3">
              {budgets.slice(0, 5).map((b) => {
                const pct = Math.min(100, Math.max(0, b.utilizationPercent || 0));
                return (
                  <div key={b._id} className="space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-semibold text-slate-700 dark:text-slate-200">
                        {b.name} <span className="text-slate-400">({b.category})</span>
                      </span>
                      <span
                        className={`font-semibold ${
                          b.isOverBudget ? 'text-rose-600' : 'text-slate-700 dark:text-slate-200'
                        }`}
                      >
                        {formatCurrency(b.actualAmount, currency)} /{' '}
                        {formatCurrency(b.allocatedAmount, currency)} ({b.utilizationPercent}%)
                      </span>
                    </div>
                    <div className="h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                      <div
                        className={`h-full rounded-full ${
                          b.isOverBudget
                            ? 'bg-rose-500'
                            : b.isNearThreshold
                              ? 'bg-amber-500'
                              : 'bg-emerald-500'
                        }`}
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </AnimatedCard>
      </div>

      {/* Recent Personal Transactions + Insights */}
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
        <AnimatedCard hoverable className="xl:col-span-2 p-5">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-sm font-semibold">Recent Personal Transactions</h2>
            <HoverSlideLink to="/expenses" className="text-xs font-medium text-emerald-600">
              View all
            </HoverSlideLink>
          </div>
          {(data?.recentTransactions || []).length === 0 ? (
            <p className="text-xs text-slate-400 py-6 text-center">
              No personal income or expenses logged yet.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead className="text-slate-500 border-b border-slate-100 dark:border-slate-800">
                  <tr>
                    <th className="py-2 text-left">Ref</th>
                    <th className="py-2 text-left">Description / Category</th>
                    <th className="py-2 text-left">Date</th>
                    <th className="py-2 text-right">Amount</th>
                    <th className="py-2 text-right">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {(data?.recentTransactions || []).map((tx) => (
                    <tr key={tx.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                      <td className="py-2.5 font-mono font-medium">{tx.reference}</td>
                      <td className="py-2.5">
                        <p className="font-medium">{tx.party}</p>
                        <p className="text-slate-400">{tx.category}</p>
                      </td>
                      <td className="py-2.5 text-slate-500">{formatDate(tx.date)}</td>
                      <td
                        className={`py-2.5 text-right font-semibold ${
                          tx.type === 'income' ? 'text-emerald-600' : 'text-slate-800 dark:text-slate-200'
                        }`}
                      >
                        {tx.type === 'income' ? '+' : '-'}
                        {formatCurrency(tx.amount, currency)}
                      </td>
                      <td className="py-2.5 text-right">
                        <StatusBadge status={tx.approvalStatus} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </AnimatedCard>

        <div className="space-y-5">
          {forecast.length > 0 && (
            <AnimatedCard hoverable className="p-5">
              <h2 className="text-sm font-semibold mb-2">3-Month Spend Forecast</h2>
              <div className="space-y-1.5 text-xs">
                {forecast.map((f) => (
                  <div key={f.month} className="flex justify-between">
                    <span className="font-mono text-slate-500">{f.month}</span>
                    <strong>{formatCurrency(f.predictedAmount, currency)}</strong>
                  </div>
                ))}
              </div>
            </AnimatedCard>
          )}

          <AnimatedCard hoverable className="p-5">
            <div className="flex items-center gap-2 mb-3">
              <Sparkles className="w-4 h-4 text-emerald-600" />
              <h2 className="text-sm font-semibold">Personal Finance Assistant</h2>
            </div>
            <form onSubmit={onAskAi} className="flex gap-2">
              <input
                type="text"
                value={aiQuestion}
                onChange={(e) => onAiQuestionChange(e.target.value)}
                placeholder="Ask about monthly savings or budgets..."
                className="flex-1 h-9 px-3 text-xs rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700"
              />
              <button
                type="submit"
                disabled={aiLoading}
                className="btn-wave btn-wave-primary h-9 px-3 rounded-xl bg-emerald-600 text-white text-xs font-semibold disabled:opacity-50"
              >
                {aiLoading ? '...' : 'Ask'}
              </button>
            </form>
            {aiAnswer && (
              <p className="mt-3 text-xs text-slate-600 dark:text-slate-300 leading-relaxed bg-slate-50 dark:bg-slate-800 p-3 rounded-xl">
                {aiAnswer}
              </p>
            )}
          </AnimatedCard>
        </div>
      </div>
    </AnimatedPage>
  );
};

const PersonalKpiCard: React.FC<{
  title: string;
  numericValue: number;
  formatter: (n: number) => string;
  subtitle: string;
  icon: React.ComponentType<{ className?: string }>;
  tone: 'emerald' | 'rose' | 'amber' | 'indigo';
}> = ({ title, numericValue, formatter, subtitle, icon: Icon, tone }) => {
  const toneCls =
    tone === 'emerald'
      ? 'bg-emerald-50 text-emerald-600 dark:bg-emerald-950/60 dark:text-emerald-400'
      : tone === 'rose'
        ? 'bg-rose-50 text-rose-600 dark:bg-rose-950/60 dark:text-rose-400'
        : tone === 'amber'
          ? 'bg-amber-50 text-amber-600 dark:bg-amber-950/60 dark:text-amber-400'
          : 'bg-indigo-50 text-indigo-600 dark:bg-indigo-950/60 dark:text-indigo-400';

  return (
    <AnimatedCard hoverable className="p-5 flex items-start justify-between">
      <div className="min-w-0 pr-2">
        <p className="text-xs font-medium text-slate-500 dark:text-slate-400">{title}</p>
        <p className="text-xl sm:text-2xl font-bold mt-1 tracking-tight text-slate-900 dark:text-white">
          <AnimatedNumber value={numericValue} formatter={formatter} />
        </p>
        <p className="text-[11px] text-slate-400 mt-1 truncate">{subtitle}</p>
      </div>
      <div className={`p-2.5 rounded-xl shrink-0 ${toneCls}`}>
        <Icon className="w-5 h-5" />
      </div>
    </AnimatedCard>
  );
};
